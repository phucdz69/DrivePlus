# DrivePlus - Launch All Microservices & Ports
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  DRIVEPLUS ECOSYSTEM - STARTING ALL PORTS" -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan

$root = $PSScriptRoot
if (-not $root) { $root = Get-Location }

# 1. Backend Node.js API (Port 4000)
Write-Host "[1/5] Launching Backend API (:4000)..." -ForegroundColor Green
Start-Process -FilePath "cmd.exe" -ArgumentList "/k title DrivePlus Backend [:4000] && cd /d `"$root\user_app3\backend`" && npm run dev"

Start-Sleep -Seconds 2

# 2. Admin Web (Port 8084)
Write-Host "[2/5] Launching Admin Web Console (:8084)..." -ForegroundColor Green
Start-Process -FilePath "cmd.exe" -ArgumentList "/k title DrivePlus Admin Web [:8084] && cd /d `"$root\admin_web`" && npm run dev"

Start-Sleep -Seconds 2

# 3. Driver App (Port 8082)
Write-Host "[3/5] Launching Driver Mobile App (:8082)..." -ForegroundColor Green
Start-Process -FilePath "cmd.exe" -ArgumentList "/k title DrivePlus Driver App [:8082] && cd /d `"$root\driver_app`" && npm run start:go"

Start-Sleep -Seconds 2

# 4. User App 3 (Port 8085)
Write-Host "[4/5] Launching User Mobile App 3 (:8085)..." -ForegroundColor Green
Start-Process -FilePath "cmd.exe" -ArgumentList "/k title DrivePlus User App 3 [:8085] && cd /d `"$root\user_app3`" && npm run start:go"

Start-Sleep -Seconds 2

# 5. Visual Simulator & Fleet Controller (Port 5050)
Write-Host "[5/5] Launching Visual Simulator & Diagrams (:5050)..." -ForegroundColor Green
Start-Process -FilePath "cmd.exe" -ArgumentList "/k title DrivePlus Dispatch Simulator [:5050] && cd /d `"$root\user_app3\backend`" && npm run sim:gui"

Write-Host "`n===================================================" -ForegroundColor Cyan
Write-Host "ALL SERVICES LAUNCHED SUCCESSFULLY!" -ForegroundColor Cyan
Write-Host "  - Backend API        : http://localhost:4000"
Write-Host "  - Visual Simulator   : http://localhost:5050"
Write-Host "  - 7 Architecture Tabs: http://localhost:5050/diagrams"
Write-Host "  - Admin Web Console  : http://localhost:8084"
Write-Host "  - Driver App Expo    : http://localhost:8082"
Write-Host "  - User App Expo      : http://localhost:8085"
Write-Host "===================================================" -ForegroundColor Cyan
