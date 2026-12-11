# ViGEmClient.dll (x64)

Native client library used to talk to the ViGEmBus driver (https://github.com/nefarius/ViGEmClient, MIT license,
Copyright (c) Nefarius Software Solutions e.U.). This copy was taken from the `vgamepad` 0.2.0 package on PyPI
(MIT license, Copyright (c) 2021 Yann Bouteiller).

    SHA-256: 2bf0cb1d809039573c922737d298a1653d4dbc61408060ff45a9bcfde82e97d2

You can verify it in PowerShell:  `Get-FileHash vendor\vigem\x64\ViGEmClient.dll`
If you prefer, build ViGEmClient yourself from source and replace this file, or point the
`DROIDPAD_VIGEM_DLL` environment variable at your own copy.

The ViGEmBus **driver** is NOT included. It is a separate, signed Windows driver you install once:
https://github.com/nefarius/ViGEmBus/releases  (project is retired upstream; version 1.22.0 is the final release and still works).
