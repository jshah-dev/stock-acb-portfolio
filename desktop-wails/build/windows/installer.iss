; Inno Setup Script for PortfolioTrckr V2 (Wails Desktop App)
; Installs side-by-side separately from v1 (Stock ACB Portfolio Tracker) and preserves all user data
; in %LOCALAPPDATA%\StockACBPortfolioTrackerGo across upgrades and uninstalls.

#define MyAppName "PortfolioTrckr V2"
#ifndef MyAppVersion
  #define MyAppVersion "2.0.0"
#endif
#define MyAppPublisher "JShah"
#define MyAppURL "https://github.com/jshah-dev/stock-acb-portfolio"
#define MyAppExeName "PortfolioTrckrV2.exe"

[Setup]
; Distinct AppId and folder for v2 so it installs cleanly alongside v1 without conflicts
AppId={{8D6B2A1E-9C4F-4E7D-B2A5-4F3E8D1C2B9A}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\PortfolioTrckrV2
DefaultGroupName={#MyAppName}
OutputDir=..\..\build\bin
OutputBaseFilename=PortfolioTrckrV2Setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}

; Ensure running v2 instances release SQLite/WAL file locks before upgrading binaries
CloseApplications=yes
CloseApplicationsFilter={#MyAppExeName}
RestartApplications=yes

; Windows File Metadata
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} Setup
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCopyright=Copyright (C) 2026 {#MyAppPublisher} ({#MyAppURL})

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\..\build\bin\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent
