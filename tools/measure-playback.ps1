param([int]$Seconds = 300, [int]$Interval = 5)
$ErrorActionPreference = 'Stop'
$main = @(Get-Process -Name sewer-tauri)
if ($main.Count -ne 1) { throw 'Expected exactly one running seWer process.' }
$mainId = $main[0].Id
$cores = [Environment]::ProcessorCount
function Read-Sample {
    $tree = @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'")
    $ids = [Collections.Generic.HashSet[int]]::new()
    [void]$ids.Add($mainId)
    do {
        $count = $ids.Count
        foreach ($process in $tree) {
            if ($ids.Contains($process.ParentProcessId)) { [void]$ids.Add($process.ProcessId) }
        }
    } while ($count -ne $ids.Count)
    $processes = @(Get-Process -Id @($ids) -ErrorAction SilentlyContinue)
    if ($mainId -notin $processes.Id) { throw 'seWer exited during the sample.' }
    $cpu = @{}
    foreach ($process in $processes) { $cpu[$process.Id] = [double]$process.CPU }
    [pscustomobject]@{
        Cpu = $cpu
        Private = ($processes | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
        Working = ($processes | Measure-Object WorkingSet64 -Sum).Sum / 1MB
    }
}
$clock = [Diagnostics.Stopwatch]::StartNew()
$first = $prev = Read-Sample
$prevTime = $clock.Elapsed.TotalSeconds
$cpuSeconds = 0.0
$memory = [Collections.Generic.List[double]]::new()
$working = [Collections.Generic.List[double]]::new()
$memory.Add($first.Private)
$working.Add($first.Working)
Write-Output "Sampling PID $mainId, $($first.Cpu.Count) processes, $cores logical CPUs."
while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
    Start-Sleep -Seconds $Interval
    $sample = Read-Sample
    $time = $clock.Elapsed.TotalSeconds
    foreach ($id in $sample.Cpu.Keys) {
        $cpuSeconds += [Math]::Max(0, $sample.Cpu[$id] - $prev.Cpu[$id])
    }
    if ((($sample.Cpu.Keys | Sort-Object) -join ',') -ne (($prev.Cpu.Keys | Sort-Object) -join ',')) {
        Write-Warning 'The WebView2 process set changed. CPU for exited processes is partial.'
    }
    $memory.Add($sample.Private)
    $working.Add($sample.Working)
    $prev = $sample
}
[pscustomobject]@{
    Seconds = [Math]::Round($time - $prevTime, 2)
    Samples = $memory.Count
    MachineCpuPct = [Math]::Round(100 * $cpuSeconds / ($time - $prevTime) / $cores, 3)
    CpuSeconds = [Math]::Round($cpuSeconds, 3)
    PrivateMeanMiB = [Math]::Round(($memory | Measure-Object -Average).Average, 2)
    PrivatePeakMiB = [Math]::Round(($memory | Measure-Object -Maximum).Maximum, 2)
    PrivateFirstMiB = [Math]::Round($memory[0], 2)
    PrivateLastMiB = [Math]::Round($memory[$memory.Count - 1], 2)
    WorkingMeanMiB = [Math]::Round(($working | Measure-Object -Average).Average, 2)
} | ConvertTo-Json
