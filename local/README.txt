ASCEND — RUN IT ON YOUR OWN COMPUTER
====================================

What you need (one time)
------------------------
1. Node.js (free). Download the "LTS" version from https://nodejs.org and
   install it with the default options. You only do this once.
2. An Anthropic API key (for the AI features). Create one at
   https://console.anthropic.com -> API Keys, and add a little credit under
   Billing. One full CV rebuild costs a few cents.
   The PDF merger, editing and exports work without a key.

Start Ascend
------------
WINDOWS: double-click  "Start Ascend (Windows).bat"
  - If Windows shows "Windows protected your PC", click "More info" then
    "Run anyway". (This appears for any script downloaded from the internet.)

MAC: double-click  "Start Ascend (Mac).command"
  - The first time, macOS may say it "cannot be opened". Right-click the file
    and choose Open, then Open again. You only need to do this once.

LINUX: run  ./start-linux.sh  in a terminal.

The first time, the window asks for your API key. Paste it and press Enter
(it is saved in a file called .env in this folder, and nowhere else).
Your browser then opens Ascend at http://localhost:4321.

Keep the black window open while you use Ascend. Close it to stop.

Good to know
------------
- Everything you create (saved CV, applications, story bank) is stored in
  your browser on this computer.
- To change the key later, open the file ".env" in this folder with Notepad
  or TextEdit, or delete it and start Ascend again to be asked afresh.
- Only you can reach this copy: it listens on your computer only, not on
  your network.
- Starting it by hand: open a terminal in this folder and type
      node server.js
