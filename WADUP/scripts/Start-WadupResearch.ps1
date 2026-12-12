[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)]
    [ValidateSet('Enroll','Supervised','Scheduled','PrepareTask','RegionalCodexAttended','EnrollResponses','RegionalResponsesAttended','ResponsesOfflineAcceptance','ResponsesRetainedComparison')]
    [string]$Mode,
    [string]$StateDir = (Join-Path $env:LOCALAPPDATA 'WADUP\VenueResearch'),
    [ValidateRange(1,500)]
    [int]$Maximum = 100,
    [string]$RetainedEvidencePath
)
$ErrorActionPreference = 'Stop'
$StateDir = [IO.Path]::GetFullPath($StateDir)
$settingsPath = Join-Path $StateDir 'device.json'
$tokenPath = Join-Path $StateDir 'device.dpapi'
$expected = 'https://abershsbvasnmexgaeje.supabase.co'

function Protect-ResearchDirectory([string]$Path) {
    [IO.Directory]::CreateDirectory($Path) | Out-Null
    if ((Get-Item -LiteralPath $Path).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Research state must use a local private directory' }
    $directoryAcl = Get-Acl -LiteralPath $Path
    $directoryAcl.SetAccessRuleProtection($true,$false)
    foreach ($sid in @([Security.Principal.WindowsIdentity]::GetCurrent().User, [Security.Principal.SecurityIdentifier]::new('S-1-5-18'))) {
        $access = [Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
        $directoryAcl.SetAccessRule($access)
    }
    Set-Acl -LiteralPath $Path -AclObject $directoryAcl
}

$current = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$inferenceRoot = Join-Path $env:LOCALAPPDATA 'WADUP\WebsiteResearchInference'
$inferenceSettingsPath = Join-Path $inferenceRoot 'openai-project.json'
$inferenceTokenPath = Join-Path $inferenceRoot 'openai-key.dpapi'
$inferenceLedger = Join-Path $inferenceRoot 'testing-ledger.sqlite'

if ($Mode -eq 'EnrollResponses') {
    if ((Test-Path -LiteralPath $inferenceSettingsPath) -or (Test-Path -LiteralPath $inferenceTokenPath) -or (Test-Path -LiteralPath $inferenceLedger)) {
        throw 'Inference enrollment already exists or needs reconciliation. Keep the existing ledger.'
    }
    $projectId = Read-Host 'Dedicated OpenAI Project ID'
    if ($projectId -cnotmatch '^proj_[A-Za-z0-9_-]{8,}$') { throw 'Enter the dedicated OpenAI project ID' }
    $confirmation = Read-Host 'After checking grant funds and confirming no purchased credits, payment method, or auto-recharge, type GRANT ONLY'
    if ($confirmation -cne 'GRANT ONLY') { throw 'Grant-only billing has not been confirmed' }
    $apiSecret = Read-Host 'Restricted OpenAI project key (hidden)' -AsSecureString
    try {
        if ($apiSecret.Length -lt 28 -or $apiSecret.Length -gt 512) { throw 'Invalid project key length' }
        $node = (Get-Command node.exe -ErrorAction Stop).Source
        Protect-ResearchDirectory $inferenceRoot
        & $node --no-warnings (Join-Path $PSScriptRoot 'website-inference-ledger.mjs') --initialize $inferenceLedger $projectId
        if ($LASTEXITCODE -ne 0) { throw 'Inference ledger initialization failed' }
        $apiSecret | ConvertFrom-SecureString | Set-Content -LiteralPath $inferenceTokenPath -Encoding ASCII
        @{ projectId = $projectId; account = $current } | ConvertTo-Json | Set-Content -LiteralPath $inferenceSettingsPath -Encoding UTF8
        Write-Output 'Restricted API key encrypted for the current Windows user. No API request was made.'
    } finally { $apiSecret.Dispose() }
    return
}

function Invoke-ResearchInference([string]$NodePath, [string]$Entry, [string[]]$Arguments) {
    $inference = Get-Content -Raw -LiteralPath $inferenceSettingsPath | ConvertFrom-Json
    if ($inference.account -cne $current) { throw 'Run as the Windows user who enrolled the inference key' }
    $confirmation = Read-Host 'Confirm grant funds remain and there are no purchased credits, payment method, or auto-recharge. Type RUN DEV'
    if ($confirmation -cne 'RUN DEV') { throw 'Attended grant-only inference was not confirmed' }
    $apiSecret = (Get-Content -Raw -LiteralPath $inferenceTokenPath).Trim() | ConvertTo-SecureString
    try {
        [PSCredential]::new('inference',$apiSecret).GetNetworkCredential().Password |
            & $NodePath --no-warnings $Entry @Arguments $inferenceLedger $inference.projectId
        if ($LASTEXITCODE -ne 0) { throw 'The inference process did not complete successfully' }
    } finally { $apiSecret.Dispose() }
}

if ($Mode -eq 'ResponsesRetainedComparison') {
    if (-not $RetainedEvidencePath) { throw 'A retained evidence file is required' }
    Invoke-ResearchInference -NodePath (Get-Command node.exe -ErrorAction Stop).Source -Entry (Join-Path $PSScriptRoot 'compare-retained-website.mjs') -Arguments @($RetainedEvidencePath)
    return
}

if ($Mode -eq 'ResponsesOfflineAcceptance') {
    Invoke-ResearchInference -NodePath (Get-Command node.exe -ErrorAction Stop).Source -Entry (Join-Path $PSScriptRoot 'test-website-responses.mjs')
    return
}

if ($Mode -eq 'Enroll') {
    if (Test-Path -LiteralPath $settingsPath) { throw 'Existing device settings found. Use a new state directory after revoking the prior credential.' }
    Protect-ResearchDirectory $StateDir
    $id = [guid](Read-Host 'WADUP-DEV worker ID')
    $publicKey = Read-Host 'WADUP-DEV publishable key'
    if ($publicKey -notmatch '^(sb_publishable_|eyJ)') { throw 'Use the public WADUP-DEV project key' }
    $secret = Read-Host 'One-time displayed worker token' -AsSecureString
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $secret | ConvertFrom-SecureString | Set-Content -LiteralPath $tokenPath -Encoding ASCII
    @{
        workerId = $id.ToString()
        project = $expected
        publicKey = $publicKey
        node = $node
        account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    } | ConvertTo-Json | Set-Content -LiteralPath $settingsPath -Encoding UTF8
    Write-Output 'Device credential encrypted for the current Windows user.'
    return
}

$settings = Get-Content -Raw -LiteralPath $settingsPath | ConvertFrom-Json
if ($settings.project -cne $expected -or $settings.account -cne $current) { throw 'Run as the enrolled DEV worker user' }

if ($Mode -eq 'PrepareTask') {
    $script = [Security.SecurityElement]::Escape($PSCommandPath)
    $state = [Security.SecurityElement]::Escape($StateDir)
    $who = [Security.SecurityElement]::Escape($current)
    $next = (Get-Date).Date.AddDays(1).AddMinutes(15).ToString('yyyy-MM-ddTHH:mm:ss')
    $xml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>WADUP-DEV narrowly scoped venue research worker. Registration and activation require approval.</Description></RegistrationInfo>
  <Triggers>
    <BootTrigger><Enabled>true</Enabled><Delay>PT2M</Delay></BootTrigger>
    <CalendarTrigger><Repetition><Interval>PT15M</Interval><Duration>P1D</Duration><StopAtDurationEnd>false</StopAtDurationEnd></Repetition><StartBoundary>$next</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger>
  </Triggers>
  <Principals><Principal id="Worker"><UserId>$who</UserId><LogonType>Password</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><StartWhenAvailable>true</StartWhenAvailable><RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable><Enabled>false</Enabled><WakeToRun>false</WakeToRun><ExecutionTimeLimit>PT20M</ExecutionTimeLimit><RestartOnFailure><Interval>PT5M</Interval><Count>2</Count></RestartOnFailure></Settings>
  <Actions Context="Worker"><Exec><Command>powershell.exe</Command><Arguments>-NoProfile -NonInteractive -File "$script" -Mode Scheduled -StateDir "$state" -Maximum 500</Arguments></Exec></Actions>
</Task>
"@
    $target = Join-Path $StateDir 'WADUP-DEV-Venue-Research.disabled.xml'
    $xml | Set-Content -LiteralPath $target -Encoding Unicode
    Write-Output $target
    return
}

$mutex = [Threading.Mutex]::new($false,'Global\WADUP-DEV-Venue-Research')
$lock = $false
try {
    try { $lock=$mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $lock=$true }
    if (-not $lock) { Write-Output 'A WADUP research worker is already running.'; return }
    $secret = (Get-Content -Raw -LiteralPath $tokenPath).Trim() | ConvertTo-SecureString
    $env:WADUP_RESEARCH_WORKER_ID = $settings.workerId
    $env:WADUP_RESEARCH_WORKER_TOKEN = [PSCredential]::new('worker',$secret).GetNetworkCredential().Password
    $env:WADUP_RESEARCH_PUBLIC_KEY = $settings.publicKey
    $runFlag = switch ($Mode) {
        'Supervised' { '--supervised' }
        'RegionalCodexAttended' { '--regional-codex-attended' }
        default { '--scheduled' }
    }
    if ($Mode -eq 'RegionalCodexAttended') { $Maximum = 1 }
    $worker = Join-Path $PSScriptRoot 'venue-research-worker.mjs'
    if ($Mode -eq 'RegionalResponsesAttended') {
        Invoke-ResearchInference -NodePath $settings.node -Entry $worker -Arguments @('--regional-responses-attended',$StateDir,'1')
    } else {
        & $settings.node $worker $runFlag $StateDir $Maximum
        if ($LASTEXITCODE -ne 0) { throw 'WADUP research worker exited before reporting success.' }
    }
} finally {
    Remove-Item Env:WADUP_RESEARCH_WORKER_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:WADUP_RESEARCH_WORKER_ID -ErrorAction SilentlyContinue
    Remove-Item Env:WADUP_RESEARCH_PUBLIC_KEY -ErrorAction SilentlyContinue
    if ($lock) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
