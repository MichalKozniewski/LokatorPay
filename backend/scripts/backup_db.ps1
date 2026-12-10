param(
    [string]$DbHost = $env:PGHOST ?? "localhost",
    [string]$DbPort = $env:PGPORT ?? "5432",
    [string]$DbName = $env:PGDATABASE ?? "lokatorpay",
    [string]$DbUser = $env:PGUSER ?? "postgres",
    [string]$BackupDir = "$PSScriptRoot\..\backups",
    [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$Timestamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$BackupFile = Join-Path $BackupDir "${DbName}_${Timestamp}.dump"

Write-Host "[$(Get-Date -Format 'u')] Rozpoczynam backup bazy '$DbName' do $BackupFile..."

# Wymaga ustawionej zmiennej środowiskowej $env:PGPASSWORD lub pliku pgpass.conf
& pg_dump -h $DbHost -p $DbPort -U $DbUser -F c -Z 6 -f $BackupFile $DbName

if (-not (Test-Path $BackupFile) -or (Get-Item $BackupFile).Length -eq 0) {
    throw "Backup nie powiódł się: plik $BackupFile nie istnieje lub jest pusty."
}

# Retencja: usuwanie plików starszych niż $RetentionDays
$CutoffDate = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -Filter "${DbName}_*.dump" |
    Where-Object { $_.LastWriteTime -lt $CutoffDate } |
    ForEach-Object {
        Write-Host "Usuwam stary backup: $($_.Name)"
        Remove-Item $_.FullName -Force
    }

Write-Host "[$(Get-Date -Format 'u')] Backup zakończony pomyślnie."