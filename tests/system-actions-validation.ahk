#Requires AutoHotkey v2.0
#SingleInstance Force
ExitApp()

^!r:: {
    Reload()
}

^!x:: {
    ExitApp()
}

^!p:: {
    Pause(-1)
}

^!s:: {
    Suspend(-1)
}
