param(
  [Parameter(Mandatory)] [string] $Server,
  [Parameter(Mandatory)] [string] $Model,
  [ValidateSet('cpu','vulkan')] [string] $Backend = 'cpu'
)

$ErrorActionPreference = 'Stop'
$runtimePath = (Resolve-Path -LiteralPath $Server).Path
$modelPath = (Resolve-Path -LiteralPath $Model).Path
$benchmarkScript = Join-Path $PSScriptRoot 'local-website-benchmark.mjs'
$prompts = & node $benchmarkScript --prompts | Out-String | ConvertFrom-Json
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
$device = if ($Backend -eq 'cpu') { '--device none -ngl 0' } else { '--device Vulkan0 -ngl 99' }
$port = Get-Random -Minimum 45000 -Maximum 61000
$base = "http://127.0.0.1:$port"

$memoryPath = Join-Path $benchmarkDir 'physical-memory.txt'
$node = (Get-Command node).Source
$monitorArgs = '"' + $benchmarkScript + '" --sample-memory "' + $memoryPath + '"'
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
  $arguments = '-m "' + $modelPath + '" --host 127.0.0.1 --port ' + $port + ' --no-webui -t 4 -c 2048 --parallel 1 ' + $device
  $process = Start-Process -FilePath $runtimePath -ArgumentList $arguments -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
  $ready = $false
  for ($attempt=0; $attempt -lt 48; $attempt++) {
    if ($process.HasExited) { throw "Local benchmark process exited. See $stderr" }
    try { $ready = (Invoke-RestMethod "$base/health" -TimeoutSec 1).status -eq 'ok' } catch { }
    if ($ready) { break }
    Start-Sleep -Milliseconds 250
  }
  if (!$ready) { throw "Local benchmark process failed to become healthy. See $stderr" }
  $startup = [math]::Round($clock.Elapsed.TotalSeconds,3)

  $results = @()
  $trials = foreach ($case in $prompts) {
    $body = @{
      messages=@(@{role='user';content=$case.prompt});temperature=0;seed=49127;max_tokens=420;stream=$false
      chat_template_kwargs=@{enable_thinking=$false}
      response_format=@{type='json_schema';json_schema=@{name='venue_benchmark';schema=$schema}}
    } | ConvertTo-Json -Depth 20 -Compress
    $trial = [Diagnostics.Stopwatch]::StartNew()
    $response = Invoke-RestMethod "$base/v1/chat/completions" -Method Post -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 45
    $choice = $response.choices[0]
    $rawPath = Join-Path $benchmarkDir ($case.id + '.json')
    [IO.File]::WriteAllText($rawPath, [string] $choice.message.content)
    $valid = $false
    try {
      $result = ConvertFrom-Json $choice.message.content -ErrorAction Stop
      if ($result.id -ceq $case.id -and $result.facts -is [array] -and @($result.PSObject.Properties).Count -eq 2) {
        $results += $result
        $valid = $true
      }
    } catch { }
    @{
      id=$case.id; valid=$valid; finishReason=$choice.finish_reason
      elapsedSeconds=[math]::Round($trial.Elapsed.TotalSeconds,3)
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
    baselineAvailableMiB=[math]::Round($memory[1] / 1MB,1)
    minAvailableMiB=[math]::Round($minAvailable / 1MB,1)
    peakSystemPhysicalUsedMiB=[math]::Round(($memory[0]-$minAvailable) / 1MB,1)
    backend=$Backend; modelSha256=$modelDigest; startupSeconds=$startup
    elapsedSeconds=[math]::Round($clock.Elapsed.TotalSeconds,3)
    cpuSeconds=[math]::Round($process.TotalProcessorTime.TotalSeconds,3)
    peakWorkingSetMiB=[math]::Round($process.PeakWorkingSet64 / 1MB,1)
    trials=$trials
  }
  $metrics | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $benchmarkDir 'metrics.json') -Encoding utf8
  ConvertTo-Json -InputObject $results -Depth 20 | Set-Content -LiteralPath $resultsFile -Encoding utf8
  & node $benchmarkScript --score $resultsFile
  if ($LASTEXITCODE -ne 0) { throw "Benchmark scoring failed. See $resultsFile" }
  Write-Output "Local metrics, outputs and logs: $benchmarkDir"
} finally {
  if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id }
  if (!$monitor.HasExited) { Stop-Process -Id $monitor.Id }
}
