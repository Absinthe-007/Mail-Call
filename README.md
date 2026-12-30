# Mail Call

A private armory log: guns, scopes and accessories with serial numbers and photos, ammo with
spending, price per round and reorder levels, cleaning supplies, storage locations and receipts.
It installs on iPhone, iPad, Mac and Windows, works with no internet, and syncs through a file in
your own Google Drive when you're online.

This repo holds only the app. Your data (serial numbers, photos, receipts) never goes here: it
stays on your devices and in your Google Drive.

- `index.html`: the app
- `sw.js`: keeps the app on the device so it opens offline
- `sync-script/Code.gs`: the small Google Apps Script that runs in your Google account and does the syncing

## Setting up the sync (once)

1. Go to script.google.com and start a new project. Name it "Mail Call sync".
2. Replace the sample code with the sync script (with your Drive file and folder IDs filled in), then save.
3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Deploy, then approve
   the permissions Google asks for.
4. Pick `showSetupLink` in the function menu and press Run. You get an email with your setup link.
5. On each device, open that link, then install the app.
