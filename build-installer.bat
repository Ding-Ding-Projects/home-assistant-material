@echo off
rem Builds a flashable operating system image, the installer for this product.
rem
rem   build-installer.bat                     VirtualBox and other virtual machines
rem   build-installer.bat rpi5-64             Raspberry Pi 5 (also rpi4-64, rpi3-64)
rem   build-installer.bat --standalone BOARD  Preload HAOS_APPLIANCE_IMAGE
rem   /s, --silent or SILENT=1 run without pausing at the end
rem
rem The build uses committed source and a fresh Linux work volume.
rem The first build takes several hours. Results land in dist\os with their SHA-256.
setlocal EnableExtensions EnableDelayedExpansion
set "BUILD_ROOT=%~dp0"
cd /d "%BUILD_ROOT%"

set "QUIET=0"
set "BOARD=ova"
set "NATIVE=0"
set "MODE=supervisor"
if /i "%SILENT%"=="1" set "QUIET=1"
:args
if "%~1"=="" goto args_done
if /i "%~1"=="/s" ( set "QUIET=1" ) else if /i "%~1"=="--silent" ( set "QUIET=1" ) else if /i "%~1"=="--deploy-assistant" ( set "NATIVE=1" ) else if /i "%~1"=="--standalone" ( set "MODE=standalone" ) else ( set "BOARD=%~1" )
shift
goto args
:args_done
set "RC=0"
if "%NATIVE%"=="1" (
  if "%MODE%"=="standalone" (set "RC=2" & echo --standalone cannot be combined with --deploy-assistant. & goto done)
  call "%BUILD_ROOT%deploy-assistant\build.bat" notest
  set "RC=!errorlevel!"
  goto done
)
set "DEFCONFIG="
if /i "%BOARD%"=="ova" set "DEFCONFIG=ova"
if /i "%BOARD%"=="generic-x86-64" set "DEFCONFIG=generic_x86_64"
if /i "%BOARD%"=="rpi5-64" set "DEFCONFIG=rpi5_64"
if /i "%BOARD%"=="rpi4-64" set "DEFCONFIG=rpi4_64"
if /i "%BOARD%"=="rpi3-64" set "DEFCONFIG=rpi3_64"
if "%DEFCONFIG%"=="" ( set "RC=2" & echo Unknown board. Use ova, generic-x86-64, rpi5-64, rpi4-64 or rpi3-64. & goto done )

echo.
echo [1/4] Checking for Docker
where docker >nul 2>&1
if errorlevel 1 (
  if "%QUIET%"=="1" (call "%BUILD_ROOT%download-dependencies.bat" /s) else (call "%BUILD_ROOT%download-dependencies.bat")
  if errorlevel 1 (set "RC=!errorlevel!" & goto done)
  if exist "%ProgramFiles%\Docker\Docker\resources\bin\docker.exe" set "PATH=%ProgramFiles%\Docker\Docker\resources\bin;!PATH!"
)
docker version >nul 2>&1
if errorlevel 1 ( set "RC=3" & echo Docker is not running. Run build.bat once, it installs and starts Docker. & goto done )

powershell -NoProfile -ExecutionPolicy Bypass -File "%BUILD_ROOT%build-companion\build-os-image.ps1" -Board "%DEFCONFIG%" -Mode "%MODE%"
set "RC=!errorlevel!"

:done
echo.
if "%RC%"=="0" (echo Installer build finished.) else (echo Installer build did not finish. Exit code %RC%.)
if "%QUIET%"=="0" pause
exit /b %RC%
