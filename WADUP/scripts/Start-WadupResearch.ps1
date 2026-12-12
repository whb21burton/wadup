[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)]
    [ValidateSet('Enroll','Supervised','Scheduled','PrepareTask','RegionalCodexAttended')]
    [string]$Mode,
    [string]$StateDir = (Join-Path $env:LOCALAPPDATA 'WADUP\VenueResearch'),
    [ValidateRange(1,500)]
    [int]$Maximum = 100
)
$ErrorActionPreference = 'Stop'
$StateDir = [IO.Path]::GetFullPath($StateDir)
$settingsPath = Join-Path $StateDir 'device.json'
$tokenPath = Join-Path $StateDir 'device.dpapi'
$expected = 'https://abershsbvasnmexgaeje.supabase.co'

if ($Mode -eq 'Enroll') {
    if (Test-Path -LiteralPath $settingsPath) { throw 'Existing device settings found. Use a new state directory after revoking the prior credential.' }
    [IO.Directory]::CreateDirectory($StateDir) | Out-Null
    $directoryAcl = Get-Acl -LiteralPath $StateDir
    $directoryAcl.SetAccessRuleProtection($true,$false)
    foreach ($sid in @([Security.Principal.WindowsIdentity]::GetCurrent().User, [Security.Principal.SecurityIdentifier]::new('S-1-5-18'))) {
        $access = [Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
        $directoryAcl.SetAccessRule($access)
    }
    Set-Acl -LiteralPath $StateDir -AclObject $directoryAcl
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
$current = [Security.Principal.WindowsIdentity]::GetCurrent().Name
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
    & $settings.node (Join-Path $PSScriptRoot 'venue-research-worker.mjs') $runFlag $StateDir $Maximum
    if ($LASTEXITCODE -ne 0) { throw 'WADUP research worker exited before reporting success.' }
} finally {
    Remove-Item Env:WADUP_RESEARCH_WORKER_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:WADUP_RESEARCH_WORKER_ID -ErrorAction SilentlyContinue
    Remove-Item Env:WADUP_RESEARCH_PUBLIC_KEY -ErrorAction SilentlyContinue
    if ($lock) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
