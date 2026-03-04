# Self-Hosted Reddit TV

Give it a subreddit and it will continuously play videos from that subrreddit.

## Run locally

From this folder, run:

```bash
node server.js
```

Then visit `http://localhost:8080`.

## How it works

- Uses a local API proxy at `/api/subreddit/<subreddit>` (avoids browser CORS/network blocking issues)
- Proxy loads Reddit listing JSON from supported listing endpoints
- Loads Reddit listing JSON for the selected sort mode
- Lets you select sort mode: `hot`, `new`, `top`, `rising`, `controversial`, or `mixed`
- Supports Reddit-hosted video, direct `.mp4`, YouTube embeds, and Vimeo embeds
- Plays inline with an HTML5 `<video>` player or `<iframe>` embed player
- Auto-plays to the next queue item when a video ends (toggleable in the UI)
- Includes previous/next controls and an interactive queue
