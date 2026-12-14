# Morning Rush

The Game mode panel loads Morning Rush into the existing road editor.
The map uses the same road construction, intersection editing and traffic
controls as Sandbox.
Select "Load Morning Rush" and confirm the traffic reset to start.
The scenario starts with the camera at its configured overview.

The game preserves the Sandbox road network and undo and redo history in memory.
Returning to Sandbox restores that state.
The current scenario edits and active traffic are discarded after confirmation.
Restarting the scenario also requires confirmation and restores its original
network and camera.
Traffic is reset when changing modes or restarting.

Scenario state and the preserved Sandbox state do not survive a page reload.
The map does not model commuting demand or include objectives.
Its area definitions are not rendered in this checkpoint.
