param(
  [Parameter(Mandatory)] [string] $Server,
  [Parameter(Mandatory)] [string] $Model,
  [ValidateSet('cpu','vulkan')] [string] $Backend = 'cpu',
  [ValidateSet('combined','narrow')] [string] $Suite = 'combined'
)

$ErrorActionPreference = 'Stop'
$runtimePath = (Resolve-Path -LiteralPath $Server).Path
$modelPath = (Resolve-Path -LiteralPath $Model).Path
$benchmarkScript = Join-Path $PSScriptRoot 'local-website-benchmark.mjs'
$promptCommand = if ($Suite -eq 'narrow') { '--narrow-prompts' } else { '--prompts' }
$scoreCommand = if ($Suite -eq 'narrow') { '--score-narrow' } else { '--score' }
$prompts = & node $benchmarkScript $promptCommand | Out-String | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Benchmark prompts failed' }

$schema = @{
  type = 'object'; required = @('id','facts'); additionalProperties = $false
  properties = @{
    id = @{type='string'}
    facts = @{type='array';items=@{
      type='object';required=@('value','excerpt');additionalProperties=$false
      properties=@{value=@{type='string'};excerpt=@{type='string'}}
    }}
  }
}

$modelDigest = (Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash
$benchmarkDir = Join-Path ([IO.Path]::GetTempPath()) ('wadup-model-score-' + [guid]::NewGuid())
$null = New-Item -Path $benchmarkDir -ItemType Directory
$stdout = Join-Path $benchmarkDir 'runtime.log'
$stderr = Join-Path $benchmarkDir 'runtime-errors.log'
$resultsFile = Join-Path $benchmarkDir 'results.json'
$device = if ($Backend -eq 'cpu') { '--device none -ngl 0' } else { '--device Vulkan0 -ngl 20 --flash-attn off' }
$port = Get-Random -Minimum 45000 -Maximum 61000
$base = "http://127.0.0.1:$port"

$memoryPath = Join-Path $benchmarkDir 'physical-memory.txt'
$childPath = Join-Path $benchmarkDir 'runtime-pid.txt'
$node = (Get-Command node).Source
$monitorArgs = '"' + $benchmarkScript + '" --sample-memory "' + $memoryPath + '" "' + $childPath + '"'
$monitor = Start-Process -FilePath $node -ArgumentList $monitorArgs -WindowStyle Hidden -PassThru
$process = $null
try {
  $memory = @()
  for ($sampleAttempt=0; $sampleAttempt -lt 60; $sampleAttempt++) {
    if ($monitor.HasExited) { throw 'Physical memory sampler exited unexpectedly' }
    if (Test-Path -LiteralPath $memoryPath) {
      $memory = @(Get-Content -LiteralPath $memoryPath)
      if ($memory.Count -ge 2) { break }
    }
    Start-Sleep -Milliseconds 100
  }
  if ($memory.Count -lt 2) { throw 'Physical memory baseline unavailable' }
  if ((Get-Item -LiteralPath $modelPath).Length -gt 1GB -and [long]$memory[1] -lt 4.5GB) {
    throw 'At least 4.5 GiB available physical memory is required for the larger model benchmark'
  }

  $clock = [Diagnostics.Stopwatch]::StartNew()
  $arguments = '-m "' + $modelPath + '" --host 127.0.0.1 --port ' + $port + ' --no-webui -t 4 -c 1024 -b 128 -ub 64 --parallel 1 --no-repack --cache-ram 0 --no-warmup ' + $device
  $process = Start-Process -FilePath $runtimePath -ArgumentList $arguments -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
  [IO.File]::WriteAllText($childPath,[string]$process.Id)
  $ready = $false
  for ($attempt=0; $attempt -lt 48; $attempt++) {
    if ($process.HasExited) { throw "Local benchmark process exited. See $stderr" }
    try { $ready = (Invoke-RestMethod "$base/health" -TimeoutSec 1).status -eq 'ok' } catch { }
    if ($ready) { break }
    Start-Sleep -Milliseconds 250
  }
  if (!$ready) { throw "Local benchmark process failed to become healthy. See $stderr" }
  $startup = [math]::Round($clock.Elapsed.TotalSeconds,3)

  function Get-ProcessGpuSharedMiB {
    try {
      $instances = Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Filter ("Name LIKE 'pid_" + $process.Id + "_%'") -ErrorAction Stop
      if ($instances) {
        [math]::Round((($instances | Measure-Object -Property SharedUsage -Sum).Sum / 1MB),1)
      }
    } catch {}
  }
  $gpuSamples = [Collections.Generic.List[double]]::new()
  if ($Backend -eq 'vulkan') {
    $counter = Get-ProcessGpuSharedMiB
    if ($null -ne $counter) { $gpuSamples.Add($counter) }
  }
  $results = @()
  $trials = foreach ($case in $prompts) {
    $caseSchema = if ($Suite -eq 'narrow') {
      @{type='object';additionalProperties=$false;required=@('answer','excerpt');
        properties=@{answer=@{type='string';enum=$case.choices};excerpt=@{type='string'}}}
    } else { $schema }
    $body = @{
      messages=@(@{role='user';content=$case.prompt});temperature=0;seed=49127;max_tokens=420;stream=$false
      chat_template_kwargs=@{enable_thinking=$false}
      response_format=@{type='json_schema';json_schema=@{name='venue_benchmark';schema=$caseSchema}}
    } | ConvertTo-Json -Depth 20 -Compress
    $trial = [Diagnostics.Stopwatch]::StartNew()
    $response = Invoke-RestMethod "$base/v1/chat/completions" -Method Post -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 70
    $requestSeconds = [math]::Round($trial.Elapsed.TotalSeconds,3)
    if ($Backend -eq 'vulkan') {
      $counter = Get-ProcessGpuSharedMiB
      if ($null -ne $counter) { $gpuSamples.Add($counter) }
    }
    $choice = $response.choices[0]
    $rawPath = Join-Path $benchmarkDir ($case.id + '.json')
    [IO.File]::WriteAllText($rawPath, [string] $choice.message.content)
    $valid = $false
    try {
      $result = ConvertFrom-Json $choice.message.content -ErrorAction Stop
      if ($Suite -eq 'narrow' -and $result.answer -cin $case.choices -and $result.excerpt -is [string] -and @($result.PSObject.Properties).Count -eq 2) {
        $results += @{id=$case.id;answer=$result.answer;excerpt=$result.excerpt}
        $valid = $true
      } elseif ($Suite -eq 'combined' -and $result.id -ceq $case.id -and $result.facts -is [array] -and @($result.PSObject.Properties).Count -eq 2) {
        $results += $result
        $valid = $true
      }
    } catch { }
    @{
      id=$case.id; valid=$valid; finishReason=$choice.finish_reason
      elapsedSeconds=$requestSeconds
      generatedTokens=$response.usage.completion_tokens
      tokensPerSecond=$response.timings.predicted_per_second
    }
  }
  $process.Refresh()
  if (!$monitor.HasExited) { Stop-Process -Id $monitor.Id }
  $memory = @(Get-Content -LiteralPath $memoryPath | Where-Object { $_ -match '^[0-9]+$' } | ForEach-Object { [long]$_ })
  $minAvailable = ($memory | Select-Object -Skip 1 | Measure-Object -Minimum).Minimum
  $metrics = @{
    memorySamples=$memory.Count-1
    peakSampledProcessGpuSharedMiB=($gpuSamples | Measure-Object -Maximum).Maximum
    baselineAvailableMiB=[math]::Round($memory[1] / 1MB,1)
    minAvailableMiB=[math]::Round($minAvailable / 1MB,1)
    peakSystemPhysicalUsedMiB=[math]::Round(($memory[0]-$minAvailable) / 1MB,1)
    backend=$Backend; suite=$Suite; modelSha256=$modelDigest; startupSeconds=$startup
    elapsedSeconds=[math]::Round($clock.Elapsed.TotalSeconds,3)
    cpuSeconds=[math]::Round($process.TotalProcessorTime.TotalSeconds,3)
    peakWorkingSetMiB=[math]::Round($process.PeakWorkingSet64 / 1MB,1)
    trials=$trials
  }
  $metrics | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $benchmarkDir 'metrics.json') -Encoding utf8
  ConvertTo-Json -InputObject $results -Depth 20 | Set-Content -LiteralPath $resultsFile -Encoding utf8
  & node $benchmarkScript $scoreCommand $resultsFile
  if ($LASTEXITCODE -ne 0) { throw "Benchmark scoring failed. See $resultsFile" }
  Write-Output "Local metrics, outputs and logs: $benchmarkDir"
} finally {
  if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id }
  if (!$monitor.HasExited) { Stop-Process -Id $monitor.Id }
}
