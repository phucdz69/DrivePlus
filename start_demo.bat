@echo off
chcp 65001 >nul
echo ===================================================
echo   DRIVEPLUS ECOSYSTEM - KHỞI ĐỘNG HỆ THỐNG
echo ===================================================
echo.
echo 1. Khởi động Backend API [Port 4000]...
start "DrivePlus - Backend Node.js [Port 4000]" cmd /k "cd /d %~dp0user_app3\backend && npm run dev"

ping -n 3 127.0.0.1 >nul

echo 2. Khởi động Admin Web [Port 8084]...
start "DrivePlus - Admin Web [Port 8084]" cmd /k "cd /d %~dp0admin_web && npm run dev"

ping -n 3 127.0.0.1 >nul

echo 3. Khởi động Driver App [Port 8082]...
start "DrivePlus - Driver App [Port 8082]" cmd /k "cd /d %~dp0driver_app && npm run start:go"

ping -n 3 127.0.0.1 >nul

echo 4. Khởi động User App 3 Partner [Port 8085]...
start "DrivePlus - User App 3 [Port 8085]" cmd /k "cd /d %~dp0user_app3 && npm run start:go"

ping -n 3 127.0.0.1 >nul

echo 5. Khởi động Trung Tâm Điều Phối va Goong Map [Port 5050]...
start "DrivePlus - Goong Map Controller [Port 5050]" cmd /k "cd /d %~dp0user_app3\backend && npm run sim:gui"

echo.
echo ===================================================
echo   TẤT CẢ CÁC CỔNG ĐÃ ĐƯỢC MỞ TRONG CÁC CỬA SỔ RIÊNG:
echo   - Backend API : http://localhost:4000
echo   - Admin Web   : http://localhost:8084
echo   - Driver App  : http://localhost:8082
echo   - User App 3  : http://localhost:8085
echo   - Goong Map   : http://localhost:5050
echo   - Diagrams    : http://localhost:5050/diagrams
echo ===================================================
echo.
pause
