---v1.5.12
# Baaja 1.5.12
Baaja TV gets a new look made for the big screen, and starts much faster.

- New Home on TV: the song you highlight fills the top of the screen, with rows of large covers below
- A slim menu on the left that opens when you go to it, with Search, Home, Library, the song playing and your account
- Moods, genres and Surprise me are big colorful cards
- Albums and playlists show the cover and Play on the left and the songs on the right
- The TV player has the colors of the cover behind the lyrics, and its buttons fade away while you listen. Press any arrow or OK to bring them back
- Baaja TV shows your last Home right away when it starts
- In TV Search, pressing up now takes you to the search box instead of the microphone
- The phone app is the same as 1.5.11

---v1.5.11
# Baaja 1.5.11
Baaja comes to Android TV, opens up fully in the car, and fits small phones better.

- New: Baaja TV, a separate app made for the TV remote, with Home, Search, Library, a full-screen player, lyrics and the queue. Install `Baaja-TV.apk` on your TV
- Sign in on the TV with your phone: open Settings, Devices, Sign in on a TV, and type the code the TV shows. Both have to be on the same Wi-Fi
- The TV can share one library with your phone and the Baaja website: history, saved albums, your own playlists and settings
- New: all of Baaja on your car's screen with Android Auto. Home, Library, Explore and History, with Surprise me, quick picks, new releases, charts and moods, and search that also finds artists, albums and playlists
- Baaja not showing in the car? Settings, Android Auto now explains how to turn it on
- Fixed: playlists were missing on the car screen
- The player now fits short phones: the artwork stays big and nothing gets cut off
- Cards no longer run off the edge on narrow phones

---v1.5.10
# Baaja 1.5.10
A fresh Home every time, and better surprises.

- Home now shows a different mix each time you open Baaja, pull down to refresh or come back after a while. Pinned items stay first
- Surprise me now picks from your whole library and from new music, and skips songs you played in the last week
- Your mix, artist mixes and Jump back in no longer always start with the same songs

---v1.5.9
# Baaja 1.5.9
Your phone and the Baaja website now share one library.

- New in Profile: Baaja on the web. Sign in with Google, and your history, followed artists, saved albums and playlists, pins and settings stay the same on both
- The first time you connect, the website takes over your phone's settings. After that, the latest change on either side counts
- Fixed: likes made offline or during a sync could get lost. They're now kept and sent to YouTube later
- Fixed: liking several songs at once now also reaches YouTube
- Fixed: saved YouTube playlists could disappear from the library or not come back after a sync

---v1.5.8
# Baaja 1.5.8
Small safety fixes.

- Backup files no longer contain your YouTube Music sign-in. Backups made before 1.5.8 still do, so keep those private or delete them
- Restoring a backup never changes the account on your phone
- On Android 11 and older, your YouTube Music sign-in and settings now stay on your phone and are left out of cloud backups
- Updates are only downloaded from Baaja's current GitHub page
- Updated a library that had a known low-risk problem

---v1.5.7
# Baaja 1.5.7
New music in your languages, songs that fit your playlists, and no more empty Home.

- New releases on Home now shows new music in the languages you chose. When you're signed in, it follows your YouTube Music history, with artists you play first
- Your own playlists now suggest songs that fit at the bottom. Tap + to add one, or Show others for more
- Fixed: after Baaja hadn't been used for a while, Home could open white and empty and keep saying "You're offline". It now reloads by itself, and offers Try again if YouTube Music doesn't answer

---v1.5.6
# Baaja 1.5.6
Downloads run at full speed again.

- Baaja no longer spaces out its requests to YouTube or pauses big downloads by itself, so playlists download as fast as before 1.5.5

---v1.5.5
# Baaja 1.5.5
Big downloads behave: no freezes, no wall of failed songs.

- Removing hundreds of downloaded songs at once now finishes in a moment instead of freezing the app with a "not responding" message
- Downloading big playlists no longer gets songs marked as failed in bulk. Baaja paces its requests to YouTube, and if YouTube asks it to slow down, downloads pause and carry on by themselves later. Manage downloads shows when they will continue.

---v1.5.4
# Baaja 1.5.4
Long tracks download at full speed.

- Long songs, bhajans and mixes now download as fast as normal songs instead of crawling at playback speed and holding up the rest of the queue

---v1.5.3
# Baaja 1.5.3
Less work in the background, so the app stays smoother and cooler.

- Coming back to Home no longer reloads your history, artist rows and radios every time; they show at once and refresh when you pull down or after 30 minutes
- Library sorts and filters your songs, albums and playlists without holding up the screen
- Downloads keep going when the screen turns off or you switch apps, instead of stalling until you open Baaja again

---v1.5.2
# Baaja 1.5.2
Smoother right after you install or update.

- Search, Library, Together, albums, artists, playlists and menus open without a stutter the first time, instead of only after Android has optimized the app overnight

---v1.5.1
# Baaja 1.5.1
A quick fix for Home.

- Switching Music video off now also hides videos on Home, including the Music videos for you row, the same as "Hide video songs"

---v1.5.0
# Baaja 1.5.0
A Home that knows you when you sign in, an Antakshari party game, Recap cards, and a phone that stays cool while you listen.

## Home
- Signed in, Home opens with your own YouTube Music shelves (Mixed for you, From your library, Your daily discover), then Jump back in, Because you listened to… and Artist mixes
- Home keeps loading more shelves as you scroll, like YouTube Music, with Mood and genres at the end
- New releases, Top charts and Music videos rows, plus a time-of-day greeting, a "For you" chip and "Pick up where you left off"
- Shelves no longer repeat songs that Speed dial or a row above already shows
- With "Hide video songs" on, videos are hidden from Home too
- An offline banner opens your downloaded songs

## New
- Antakshari in Together: teams, the last-letter rule (Devanagari too), a ring timer, song hints and scores
- Recap: your week, month or year as a shareable card (Stats → share)
- Search opens with genre tiles; the player header says what it's playing from

## Downloads
- See storage used and free, download on Wi-Fi only, and auto-download liked songs
- Plain reasons when something waits or fails, and expired links retry by themselves

## Faster and cooler
- Playback uses about a quarter of the CPU it did, so the phone stays cooler on long listening sessions
- Volume levelling and the equalizer process audio far more efficiently
- Smoother Home scrolling with fewer redraws and database lookups
- Fixed a white screen after Android closed the app in the background; startup code is compiled ahead of time
- Music videos only use the official upload, never a fan lyric video

---v1.4.0
# Baaja 1.4.0
Music videos, Device Connect, blocklists and a tidier Settings.

## Music videos
- Songs with an official music video get a note | camera switch in the player. Tap the camera and the video plays right in the player card, with the song's own sound
- Only real, official videos are used: no lyric videos, covers or fan uploads. Songs without one don't show the switch
- The picture stays in step with the song, and Baaja finds where the song starts in the video, so long intros no longer leave it behind
- Going home while a video plays shrinks it into a Picture-in-Picture window
- Settings > Music video: switch videos off, pick the quality (up to 1080p) or open songs in Video automatically

## Device Connect
- Control Baaja on another phone or tablet on the same Wi-Fi: play, pause, skip and seek after entering its 6-digit code
- "Play here" takes the song over at the same spot and stops it on the other phone
- The code is never sent over the network, and wrong guesses are slowed down and locked out after a few tries

## Blocklists and filters
- Block an artist or hide anything from Home from its menu, with Undo
- Hide podcasts, and block AI-generated artists using the community AiSList list
- Previews, short clips and videos that aren't music are always left out
- "Hide video songs" is now off by default

## Recommendations
- Radio keeps finding new songs instead of repeating ones you just heard, and chips in the queue let you steer it
- Choose which sections appear on Home
- Signed in, Home uses YouTube's own Quick picks

## Settings
- Reorganised into Listening, Your music and App, so every option has one obvious place
- Search settings from the top of the page
- New pages: Sound, Player, Music video, Queue and radio, Sleep and alarms, Recommendations, Filters and blocks, Lyrics, Library and playlists, Downloads and storage, Backup and restore, Devices, Privacy and About Baaja
- Pick an app icon: Original, Ink, Light, Sunset or Ocean
- Lyrics text size and line spacing, with a live preview

## Playback
- Choose how far double-tap seeks, and let repeated taps add up
- Keep paused when changing songs
- "Stop music on task clear" is now on by default

## Downloads and search
- New Downloads page: live progress, pause or resume everything, retry or cancel
- Import playlists from Spotify, Deezer and Apple Music links
- The mic in the search bar now opens song recognition, like the big mic, and the recognition screen is simpler with a Start and Stop button

## Fixes
- The player no longer leaves an empty gap under the artist name
- Opening the player no longer lags while it checks for a video
- Songs by blocked artists can't make the queue skip forever, and anything you pick yourself still plays
- Home-screen shortcuts and the Android TV launcher work with every app icon
- Videos stop streaming when the app is out of sight

---v1.3.6
# Baaja 1.3.6
A proper quick opening animation.

## Opening
- Every launch after the first now opens with a short animation of about half a second: the logo pops up and a circle of purple closes onto it, revealing the app. It is the same motion the very first intro ends with, just much faster
- The very first launch still plays the full intro

---v1.3.5
# Baaja 1.3.5
A quicker start and a cleaner Home.

## Opening
- Baaja no longer holds its intro for 4 seconds every time. The first ever launch plays the intro in about 2.7 seconds, and every launch after that uses a quick opening of about a third of a second
- The launch screen is drawn first and the animation starts once the app behind it is ready

## Look
- The mini player and the bottom bar now float over the list, with no white strip behind them

## Home
- Removed the row of artists from the top of Home

## Fixes
- Fixed a possible crash on Home when the same community playlist showed up twice

---v1.3.4
# Baaja 1.3.4
A crash fix.

## Fixes
- Fixed a crash when tapping "Play next" or "Add to queue" while the player was still starting (seen on Android 15)
- If the player service starts without a player, the app now reconnects to it by itself instead of staying stuck
- A failed queue action no longer closes the app
- "Play next" and "Add to queue" tell you when the player isn't ready yet, instead of doing nothing

## Small improvements
- Baaja asks to show notifications when your first song plays, not as soon as you open the app
- Speed dial titles are easier to read on light covers
- "Cached" and "My Top 50" in Library now have a short description like the other tiles

---v1.3.3
# Baaja 1.3.3
Better sound, a Home like YouTube Music's, and a calmer look.

## Sound
- "High" quality now really plays the best stream on mobile data too (before, it quietly used a 48 kbps stream)
- Songs played once at low quality are fetched again in better quality when you want it
- The player shows what is playing, like "OPUS · 154 kbps", and files on your phone show their quality too
- "Reset sound to default" in the Equalizer now also turns the equalizer off

## Home and recommendations
- Signed in, Home shows your YouTube Music rows first (Quick picks, Listen again, Mixed for you), just like YouTube Music
- YouTube Music's own Speed dial joins Baaja's, so it no longer shows up twice
- Quick picks mixes in new songs, and skips the ones already on Speed dial
- New "Not interested" in song menus: YouTube Music suggests less like it
- Home refreshes when you come back after a while, and after signing in or out
- Search shows trending searches before you type

## Design
- Speed dial titles sit on the artwork and fit on two lines
- Share and Like on the player are round buttons, so long song titles fit
- The mini player has a Next button
- Lighter chips, and the bar at the bottom no longer lets songs peek through
- Page titles line up with the content below them
- Empty Liked and Downloaded tiles tell you how to fill them
- The Immersive player is gone

## Fixes
- Fixed a crash on Home when two artists you listen to share an album, and the same risk in search suggestions
- A shared song link opened while Baaja is closed now plays that song instead of your old queue
- Tapping two songs quickly plays the one you tapped last
- Songs whose best quality is already low are no longer downloaded again on every play
- Signing out and back in quickly no longer leaves Home on the old account
- "Not interested" on a liked song removes the like here too
- Switching from Home to Search no longer jumps
- The crash screen can open a ready-to-send GitHub report, with account cookies, tokens, emails and file names blanked out first

---v1.3.2
# Baaja 1.3.2
Downloads you can trust, and menus that open every time.

## Downloads
- The Downloaded bar now shows your download as it happens: "Downloading 61 of 202 songs", and the size goes up live
- Stopping a playlist download only stops the songs still waiting; songs already downloaded stay
- Big playlists queue up much faster, so they no longer stall partway
- Downloads left waiting when the app closed carry on by themselves when you open it again
- The Downloaded count on Library now matches the number inside Downloaded

## Fixes
- The ⋮ menu on Liked and Downloaded opens again (it only dimmed the screen before)
- Song, playlist and selection menus open at the right height instead of jumping up and down
- "Remove from library" now says "Take it out of your library" underneath
- Home: the Your mix card lines up properly and the whole card plays your mix when tapped
- Artist mix tiles on Home are all the same height
- Speed dial no longer repeats the artists already shown at the top of Home (artists you pin yourself stay)

---v1.3.1
# Baaja 1.3.1
Home, Explore and Library follow your YouTube Music account, plus a round of fixes.

## Changes
- Signed in with Google, Home is built from your YouTube Music listening history, the artists you follow and your liked songs, from the very first launch
- New "Because you liked…" shelves on Home, built from your most recent likes
- Home starts with Speed dial, like YouTube Music, followed by your mix, artist mixes and "Jump back in"
- The Podcasts chip is gone from Home; the mood chips come from your account
- A new look for the Surprise me tile
- Artist photos now show in Your mix, artist mixes and your top artists on Home and Profile
- Removed the home screen widgets
- The Baaja GitHub page moved to github.com/harshaltiwari-build/Baaja and the website to harshaltiwari-build.github.io/Baaja

## Fixes
- Explore: New releases no longer comes up empty, and Charts keeps trying until it loads
- Explore scrolls all the way down past the mini player
- Mood and genre pages: song covers no longer cover the titles or overlap each other
- Menus (like the one on Liked songs) are only as tall as their options, with no empty white area

---v1.3.0
# Baaja 1.3.0
Widgets that do real jobs, in Baaja's own look.

## New features
- Eight home screen widgets: Now playing, Resume, Sleep timer, Music alarm, Up next, Search and Identify, Quick play and Listen together
- Now playing shows the song, how far you are, a heart, previous, play, next and a sleep button, in light and dark
- Resume picks up the last song with one tap
- Sleep timer: tap 15, 30 or 60 minutes or the end of the song, see what is left, add 15 minutes or cancel
- Music alarm: see the next alarm and switch it on or off without opening the app
- Up next lists the next songs and a tap jumps to one
- Search and Identify opens search, or starts naming a song playing around you
- Quick play starts your liked songs, your downloads or your top songs in one tap
- Listen together shows your room code and lets you share it

## Changes
- The older player widgets now use the Baaja look too
- The artist picker and mixes fit small phones and large text sizes

---v1.2.0
# Baaja 1.2.0
Home now learns your taste, starting from the moment you open the app.

## New features
- Tell Baaja what you like: after "Continue as guest" you pick your music languages and then at least 5 artists. Every pick brings in more artists like it
- A Home made for you: a "Your mix" card, an artist mix for each artist you picked, and "Because you like…" rows you can scroll sideways
- Home keeps learning by itself. At first it follows your picks, then it adds what you listen to ("Listen again", "Because you listened to…"), and after a while your listening leads, with new releases from artists you play
- Settings > Content has Music languages and Favourite artists, so you can change your picks or clear them all at any time
- After you sign in with Google, a Welcome back screen shows your account and what is being brought over from YouTube Music
- About has Website and GitHub buttons

## Changes
- Mixes are longer: each artist now brings up to 40 songs
- The Google sign-in button shows the real Google logo
- Lyrics you are not on are easier to read
- Listen Together fills in your name from your profile and the Start a room button is always ready
- The Explore charts tile tries again if the first load fails
- Artist names under avatars can wrap to two lines

---v1.1.2
# Baaja 1.1.2
Updates now install from inside the app, plus a round of fixes.

## New features
- In-app updater: download the new version and install it without leaving Baaja. The file is checked to be Baaja's own before the installer opens

## Changes
- Update checks now read the release version, so new versions are found reliably
- The settings button is now an outlined circle that matches the profile picture, and Explore has it too
- The sign-in page no longer has its top covered by the title bar
- Charts fill the screen with trending songs when charts are not available in your region
- Listen Together: a short "How it works" card sits at the top and connecting happens when you start or join a room
- An empty Library now explains how to add playlists
- Lyrics options have their own page in Appearance
- People updating Baaja skip the Welcome screen
- The profile dot only shows when a newer version exists
- The launch screen shows the whole logo tile
- Your sign-in is no longer included in cloud backups
- The artist page has a larger photo with the name on it, and Play, Subscribe and radio on one row
- Plain-HTTP traffic is now blocked except to this device, and one background receiver is no longer open to other apps
- A new launch animation: the logo stays exactly where the system splash leaves it, rises as the scene pops in, then a circle of purple closes onto it and the logo flies up into the Home header
- No white flash behind screens while they change, in dark mode too
- The volume slider is a bold outlined bar with a speaker button and the level shown, and the Identify song and Behind the song pages no longer start with a big gap
- Behind the song has a Go to artist button
- About says Baaja is designed and built by Harshal Tiwari and credits Metrolist, InnerTune and OuterTune
- Hide explicit content, hide video songs and hide YouTube Shorts are on by default (change them any time in Settings > Content)
- Every screen stays upright, whatever your phone's auto-rotate is set to
- Removed Import from Spotify, since it could not be made reliable

---v1.1.1
# Baaja 1.1.1
A small clean-up after 1.1.0.

## Changes
- Queue settings: "Keep playing similar music" now also covers similar content, so there is one switch instead of two
- Removed the "App language" row from Settings, since Baaja is English only

---v1.1.0
# Baaja 1.1.0
Every screen now follows Baaja's own look, with new features for listening and your library.

## Design
- All screens restyled: Home, Explore, Search, Library, Album, Artist, Playlists, Player, Lyrics, Queue, Profile and Settings
- Dialogs, menus, sheets and notices follow the same outlined look
- A new animated Splash, Welcome and Login flow, and a new app logo
- Speed dial on Home restyled, with a "Surprise me" card
- Smoother animations: press effects, screen transitions, a sliding bottom bar and a springier player
- Explore shows real cover art on Charts and New releases, with a sticker on every mood
- Always four tabs at the bottom (Home, Search, Together, Library); portrait only
- The app's colours are fixed to Baaja's own and no longer change with the music you play
- Mini player: one design with two background styles, follow theme or album gradient
- Player: one play button colour, and two seek bar styles (wavy and squiggly)

## New features
- Lyric preview under the artwork in the player, and an optional immersive player
- Audio output picker, optional 32-bit float output, and Automix transitions
- Smart downloads of your most-played songs
- Play music files stored on your phone
- Import playlists from Spotify (with your own Spotify key) or from a CSV file
- Import playlists from YouTube Music by link, or pick from your own playlists when signed in
- Charts and New releases now show a loading state, a fallback and a Try again button
- Edit your profile: name, tagline and photo, stored on your device
- Behind the Song: facts and your listening history for any track

## Changes
- Removed AI features, Integrations (Discord, Last.fm, ListenBrainz), Wrapped and the theme customiser
- Release notes no longer appear in Settings
- Settings simplified: the Player page is split into Playback, Player, Queue and Timers & alarms; Sound shaping moved into the Equalizer; one Transition style picker; one "Keep playing similar music" switch; proxy, lyrics provider choices and several technical switches removed
- English only for now
- Listen Together shares a plain room code, and asks before first using its community server
- Spotify keys are left out of backups

---v1.0.0
# Baaja 1.0.0
The first release of Baaja.

## Highlights
- New name and identity: Baaja (बाजा), with its own app icon and themed icon
- New light design: white surfaces, bold ink outlines with offset shadows, and a purple accent, plus a matching dark mode
- Floating, outlined navigation bar and an outlined mini player
- Album-art colours still tint the app while music plays

## New features
- Sound shaping: stereo width, left/right balance, and bass and treble controls (Settings → Player)
- Separate audio quality for Wi-Fi, mobile data and downloads
- Show the codec and bitrate under the seek bar
- Skip non-music segments with SponsorBlock (off by default; only a short hash of the song ID is sent)
- Automatic daily or weekly backups to a folder you choose, keeping the 5 newest
- Heart-burst animation when you like a song
- Animated glow for the gradient player background, and optional spinning album art

## Changes
- Installs as its own app (`com.baaja.music`)
- Update checks now come from this repository's releases
- Removed the old upgrade prompt and external community links
