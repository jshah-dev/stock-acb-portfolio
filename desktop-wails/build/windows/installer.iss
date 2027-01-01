; Inno Setup Script for Stock ACB Portfolio Tracker v2 (Wails Desktop App)
; Preserves all user database files in %LOCALAPPDATA%\StockACBPortfolioTrackerGo across upgrades and uninstalls.

#define MyAppName "Stock ACB Portfolio Tracker"
#ifndef MyAppVersion
  #define MyAppVersion "2.0.0"
#endif
#define MyAppPublisher "JShah"
#define MyAppURL "https://github.com/jshah-dev/stock-acb-portfolio"
#define MyAppExeName "PortfolioTrckrV2.exe"

[Setup]
; Distinct AppId for v2 so upgrades replace binaries in-place cleanly without touching user data
AppId={{8D6B2A1E-9C4F-4E7D-B2A5-4F3E8D1C2B9A}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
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

; Ensure running instances release SQLite/WAL file locks before upgrading binaries
CloseApplications=yes
CloseApplicationsFilter=*.exe
RestartApplications=yes

; Windows File Metadata
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} v2 Setup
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
