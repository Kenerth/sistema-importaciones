; NSIS hooks for the Windows installer (spec 08, Fase 5).
; Installs desktop, Start Menu and startup shortcuts and registers the daily 20:00 backup task.
; Uninstall removes the scheduled task and the shortcuts. Data in %APPDATA% is left untouched.

!macro NSIS_HOOK_POSTINSTALL
  ; Desktop and Start Menu shortcuts.
  CreateShortCut "$DESKTOP\Sistema Recicladora.lnk" "$INSTDIR\recicladora.exe" "" "$INSTDIR\recicladora.exe" 0
  CreateShortCut "$SMPROGRAMS\Sistema Recicladora.lnk" "$INSTDIR\recicladora.exe" "" "$INSTDIR\recicladora.exe" 0

  ; Start the desktop app automatically when the user signs in.
  CreateShortCut "$APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Sistema Recicladora.lnk" "$INSTDIR\recicladora.exe" "" "$INSTDIR\recicladora.exe" 0

  ; Daily local SQLite backup at 20:00 using the headless --backup mode.
  ExecWait '"$SYSDIR\schtasks.exe" /Create /F /SC DAILY /ST 20:00 /TN "SistemaRecicladoraRespaldo" /TR "$\"$INSTDIR\recicladora.exe$\" --backup"'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ExecWait '"$SYSDIR\schtasks.exe" /Delete /F /TN "SistemaRecicladoraRespaldo"'
  Delete "$APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\Sistema Recicladora.lnk"
  Delete "$DESKTOP\Sistema Recicladora.lnk"
  Delete "$SMPROGRAMS\Sistema Recicladora.lnk"
!macroend
