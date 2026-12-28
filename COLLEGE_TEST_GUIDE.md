# Test LabGuard on the college computers

Follow this from top to bottom. Your laptop runs LabGuard (the **server**). Each lab PC runs a small program (the **agent**) that sends its readings to your laptop.

Allow about 1 hour. Two lab PCs are enough to test everything.

## Before you leave home

You need internet for this part. Lab PCs need no internet and no Python.

1. **Get permission.** Ask the lab in-charge to allow the test and note which PCs you may use. Say that you will run one program from a USB drive, and that your laptop will accept connections on ports 8000 and 3000.
2. **Check the agent folder.** Open `agent\dist\LabGuard-Agent`. It should hold `connect.bat`, `connect.ps1` and `labguard-agent.exe`. If it is missing, double-click `agent\build-kit.bat`.
3. **Copy the `LabGuard-Agent` folder to a USB drive.**
4. **Do one practice start.** Connect to any Wi-Fi and double-click `start-lan.bat`:
   - Enter your email, your name and a password of at least 12 characters. The password stays hidden while you type. **Write it down.** This is your real admin account.
   - Answer `y` to the firewall question, then **Yes** in the Windows prompt.
   - After about a minute your browser opens LabGuard. Sign in, then close the two windows named **LabGuard API** and **LabGuard Web**.
5. **Pack** your charger, the USB drive and a network cable.

`start.bat` is different: it shows made-up demo data and works only on your laptop. Use it for presentations and `start-lan.bat` for the lab.

## Part 1: Start the server at college

1. Connect your laptop to the **same network** as the lab PCs. A cable into the lab's network is the safest choice.
2. Stop the laptop from sleeping: Settings > System > Power > set sleep to **Never** while plugged in.
3. Double-click `start-lan.bat`. When it is ready it prints lines like these (your numbers will differ):

   ```
   From other PCs   : http://192.168.1.20:3000
   Agent server     : http://192.168.1.20:8000
   ```

   Write down the number, such as `192.168.1.20`. This guide calls it **SERVER-IP**.
4. Leave the two LabGuard windows open. Closing them stops the server.

**Check the connection first.** On a lab PC, open a browser and go to `http://SERVER-IP:3000/health`. It must say **Server Connected**. If it does not, go to [If something fails](#if-something-fails) before you continue.

## Part 2: Set up LabGuard

On your laptop, open `http://localhost:3000` and sign in.

1. **Admin** > Computer Labs: create a lab, for example `Computer Lab 1`.
2. **Admin** > Staff Accounts: create two test accounts, one **Staff** and one **Viewer**.
3. Still in Admin, choose **Manage members** for your lab (skip this if it says **Managing**). Add the staff account with the lab role **Staff**, and the viewer account with the lab role **Viewer**.
4. **Alert Rules** > **New rule**. Create these four. The quick-fill buttons do most of the typing. The first limits are low on purpose, so that you see alerts without overloading a PC.

   | Quick fill | Change the limit to | Checks in a row |
   |---|---|---|
   | High RAM | `10` | 2 |
   | Disk Full | `5` | 1 |
   | High CPU | `85` (no change) | 2 |
   | PC Offline | `120` (no change) | 1 |

## Part 3: Connect a lab PC

Repeat this for each PC.

1. On the lab PC, open Command Prompt and type `hostname`. Note the name.
2. On your laptop: **Computers** > **Add a lab computer** > choose the lab, type that name, **Add Computer**. Then open that computer's page.
3. Choose **Generate setup key** and leave the page open. The key is shown only once.
4. Copy the `LabGuard-Agent` folder from the USB drive to the lab PC's desktop and double-click `connect.bat`.
5. Enter **SERVER-IP**, then the setup key. To avoid typing the key, sign in to `http://SERVER-IP:3000` on the lab PC, generate the key there, copy it, and right-click in the black window to paste. Log out of LabGuard on that PC afterwards.

**Expected:** the window says `heartbeat accepted`, and the computer's page says **Connected** and **Online** within about 30 seconds.

Use a new key for each PC. Keep the agent window open, because closing it stops reporting.

> **Not connected yet?** A PC that you added but have not connected also raises an offline alert. It clears when the PC connects.

## Part 4: Test every feature

Tick each row. Do them in this order.

| # | Do this | You should see | OK? |
|---|---|---|---|
| 1 | Open **Overview** | The number online matches the PCs you connected | ☐ |
| 2 | Open a PC's page. Compare CPU, memory and disk with Task Manager on that PC | Similar values. CPU changes fast, so it will not match exactly | ☐ |
| 3 | Wait 3 minutes and look at **History** | The lines grow. Try 1 hour, 24 hours and 7 days | ☐ |
| 4 | **Edit name** on that page | The new label also appears in Computers | ☐ |
| 5 | In **Computers**, search a name, then click **Online** and **Offline** in the strip | The list changes to match | ☐ |
| 6 | Open **Alerts** about 2 minutes after connecting | A memory alert and a disk alert for each PC | ☐ |
| 7 | Open the memory alert > **Acknowledge** | State becomes Acknowledged | ☐ |
| 8 | **Incidents** > **New incident**. Choose the lab, type a title, tick the memory alert, create it | The incident opens with 1 attached alert | ☐ |
| 9 | **Attach alert** > choose the disk alert > **Attach** | 2 attached alerts | ☐ |
| 10 | **Edit details**, then **Acknowledge** | The new title and state are saved | ☐ |
| 11 | Type how it was fixed > **Resolve incident** | State becomes Resolved, with your note | ☐ |
| 12 | **Reports** > **Download CSV for Excel** | Excel opens it, with the lab name and your note | ☐ |
| 13 | **Alert Rules** > edit High RAM to `99` | The open memory alert clears at the next check-in, within 30 seconds | ☐ |
| 14 | Close the agent window on PC 1. Start a timer | **Delayed** after 2 minutes. An offline alert within about 3 minutes | ☐ |
| 15 | Keep waiting | **Offline** after 10 minutes | ☐ |
| 16 | On PC 1, run `connect.bat` again with the same key | Online again. The offline alert clears by itself | ☐ |
| 17 | Unplug PC 2's network cable for 1 minute, then plug it back in | Its window shows failed attempts, then `heartbeat accepted` again | ☐ |
| 18 | Close the **LabGuard API** window, then run `start-lan.bat` again (close LabGuard Web first) | Your data is still there, and the PCs reconnect without help | ☐ |
| 19 | On PC 2's page, choose **Revoke key** | Its window says the server refused the key. The PC stops reporting | ☐ |
| 20 | **Generate setup key** again and reconnect PC 2 | Online again | ☐ |
| 21 | **Disable computer**, wait a minute, then **Enable computer** | It shows Disabled and stops updating, then updates again | ☐ |
| 22 | Sign in as the **Viewer** in a private window | Can look at everything in the lab. No New incident button and no Admin page | ☐ |
| 23 | Sign in as the **Staff** account | Can handle alerts and incidents. Adding a computer is refused | ☐ |
| 24 | In **Admin**, set a new password for the Viewer | The Viewer is signed out and must use the new password | ☐ |
| 25 | **Admin** > Activity History | Your changes are listed with times and names | ☐ |
| 26 | Type a wrong password on the sign-in page | A clear error, and no sign-in | ☐ |
| 27 | Open `http://SERVER-IP:3000` on your phone (same network) | The pages fit the screen | ☐ |

**To test an Ubuntu PC:** copy the whole `agent` folder to it (without `build`, `dist` and `.venv`), open a terminal in that folder and run `bash ./connect.sh`. It needs Python 3.12 (`sudo apt install python3.12-venv` on Ubuntu 24.04) and internet the first time.

**Record for your report:** the Windows version of each PC (`winver`), the number of PCs, the times from rows 14 to 16, and screenshots of Overview, one PC's page, an alert and the CSV.

## If something fails

| Problem | What to do |
|---|---|
| Lab PC cannot open `http://SERVER-IP:3000/health` | 1. Check that it opens on your laptop. 2. Check that both PCs are on the same network. Run `ipconfig` on each: the first three numbers usually match. 3. Run `start-lan.bat` again and answer `y` to the firewall question. 4. Try a cable instead of Wi-Fi, because many college Wi-Fi networks stop devices from talking to each other. |
| Still blocked with the firewall rule in place | In Windows Defender Firewall > Advanced settings > Inbound Rules, look for a **Block** rule for `python.exe` or `node.exe`. A block rule beats an allow rule. Disable it, and enable it again after the test. |
| The college network separates the PCs | Ask the lab in-charge which network port or VLAN to use. To show that LabGuard itself works, connect your laptop and one other laptop to a phone hotspot. |
| "Port 8000 is already in use" | Close the earlier LabGuard API and LabGuard Web windows. |
| It printed the wrong address (VPN, or two networks) | Turn off the VPN, or set the address yourself with the command below, then start again. |
| Your laptop's address changed (restart, other network) | Run `start-lan.bat` again and note the new SERVER-IP. Run `connect.bat` on each lab PC with the new address and the **same key**. |
| Windows or the antivirus stops `labguard-agent.exe` | The file is not signed, so this can happen. Ask the lab in-charge to allow it. Do not turn the antivirus off. |
| "The server refused this PC's setup key" | The key was mistyped or revoked, or the PC is disabled. Generate a new key on that PC's page. |
| PC is online but there are no alerts | Check that the rule is for the right lab and is Enabled. |
| You forgot the admin password | Rename `services\api\labguard-lan.db` and start again. You then begin with an empty database. |

Setting the address yourself, in PowerShell inside the project folder:

```powershell
$env:LABGUARD_LAN_IP = "192.168.1.20"; .\start-lan.bat
```

## When you finish

1. Close the agent window on every lab PC and delete the `LabGuard-Agent` folder. The agent installs nothing and does not start with Windows.
2. Revoke each PC's key on its page.
3. Close both LabGuard windows on your laptop.
4. Remove the firewall rule. Open PowerShell as administrator and run:

```powershell
Remove-NetFirewallRule -DisplayName "LabGuard LAN"
```

Your test data stays in `services\api\labguard-lan.db`. Keep a copy for your report.

## Know these limits before your viva

- Traffic inside the lab uses plain HTTP, so use this setup only on a trusted lab network. A permanent setup needs HTTPS.
- The agent runs in a window. It does not start by itself after a restart.
- LAN mode uses SQLite. It handled 60 simulated PCs checking in at the same moment on one laptop. For a permanent setup, use PostgreSQL.
- Only the lab test itself can show that LabGuard works on your college's PCs and network. It has not been tested there or on Ubuntu yet.
