; Where there is an installation, the new one takes its place. Asking again who it is for would let
; someone keep two copies: one for the person and one for everybody.
!macro customInstallMode
  !ifndef BUILD_UNINSTALLER
    ${if} $hasPerMachineInstallation == "1"
      StrCpy $isForceMachineInstall "1"
    ${elseif} $hasPerUserInstallation == "1"
      StrCpy $isForceCurrentInstall "1"
    ${endif}
  !endif
!macroend
