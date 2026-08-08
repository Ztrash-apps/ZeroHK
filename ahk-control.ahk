#Requires AutoHotkey v2.0
#SingleInstance Off
DetectHiddenWindows(true)

if A_Args.Length < 2
    ExitApp(2)

pid := Integer(A_Args[1])
action := A_Args[2]
commandId := action = "pause" ? 65306 : action = "exit" ? 65307 : 0
if !commandId
    ExitApp(3)

try PostMessage(0x0111, commandId, 0, , "ahk_pid " pid)
catch
    ExitApp(4)
ExitApp(0)
