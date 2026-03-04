const form = document.getElementById("subreddit-form");
const subredditInput = document.getElementById("subreddit-input");
const sortInput = document.getElementById("sort-input");
const autoplayNextInput = document.getElementById("autoplay-next-input");
const player = document.getElementById("player");
const embedPlayer = document.getElementById("embed-player");
const titleEl = document.getElementById("title");
const infoEl = document.getElementById("info");
const queueEl = document.getElementById("queue");
const statusEl = document.getElementById("status");
const prevButton = document.getElementById("prev");
const nextButton = document.getElementById("next");

let currentSubreddit = "videos";
let currentSort = "hot";
let playlist = [];
let currentIndex = -1;
let currentEmbedProvider = "";
let lastAutoAdvanceAt = 0;
let lastYouTubeState = null;

function setStatus(message) {
  statusEl.textContent = message;
}

function sanitizeSubreddit(value) {
  return value.trim().replace(/^r\//i, "").replace(/\s+/g, "");
}

function shouldAutoAdvance() {
  return Boolean(autoplayNextInput?.checked);
}

function autoAdvanceNext() {
  if (!shouldAutoAdvance()) {
    return;
  }

  const now = Date.now();
  if (now - lastAutoAdvanceAt < 1000) {
    return;
  }

  lastAutoAdvanceAt = now;
  playNext();
}

function showVideoPlayer(url) {
  currentEmbedProvider = "";
  lastYouTubeState = null;
  embedPlayer.classList.add("is-hidden");
  embedPlayer.src = "";
  player.classList.remove("is-hidden");
  if (!url) {
    player.removeAttribute("src");
    player.load();
    return;
  }
  player.src = url;
  player.play().catch(() => {
    setStatus("Autoplay blocked. Press play to start.");
  });
}

function showEmbedPlayer(source) {
  player.pause();
  player.removeAttribute("src");
  player.load();
  player.classList.add("is-hidden");
  embedPlayer.classList.remove("is-hidden");
  currentEmbedProvider = source.provider || "";
  lastYouTubeState = null;
  embedPlayer.src = source.url;
}

function resetPlayerView() {
  showVideoPlayer("");
}

function parseYouTubeEmbedUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      const id = url.pathname.slice(1);
      if (!id) {
        return "";
      }
      const embedUrl = new URL(`https://www.youtube.com/embed/${id}`);
      embedUrl.searchParams.set("autoplay", "1");
      embedUrl.searchParams.set("enablejsapi", "1");
      embedUrl.searchParams.set("playsinline", "1");
      embedUrl.searchParams.set("origin", window.location.origin);
      return embedUrl.toString();
    }

    if (host.endsWith("youtube.com")) {
      if (url.pathname === "/watch") {
        const id = url.searchParams.get("v");
        if (!id) {
          return "";
        }
        const embedUrl = new URL(`https://www.youtube.com/embed/${id}`);
        embedUrl.searchParams.set("autoplay", "1");
        embedUrl.searchParams.set("enablejsapi", "1");
        embedUrl.searchParams.set("playsinline", "1");
        embedUrl.searchParams.set("origin", window.location.origin);
        return embedUrl.toString();
      }

      const shortMatch = url.pathname.match(/^\/shorts\/([^/]+)/);
      if (shortMatch) {
        const embedUrl = new URL(`https://www.youtube.com/embed/${shortMatch[1]}`);
        embedUrl.searchParams.set("autoplay", "1");
        embedUrl.searchParams.set("enablejsapi", "1");
        embedUrl.searchParams.set("playsinline", "1");
        embedUrl.searchParams.set("origin", window.location.origin);
        return embedUrl.toString();
      }
    }
  } catch (_) {
    return "";
  }

  return "";
}

function parseVimeoEmbedUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "");
    if (!host.endsWith("vimeo.com")) {
      return "";
    }

    const idMatch = url.pathname.match(/\/(\d+)/);
    if (!idMatch) {
      return "";
    }

    const embedUrl = new URL(`https://player.vimeo.com/video/${idMatch[1]}`);
    embedUrl.searchParams.set("autoplay", "1");
    embedUrl.searchParams.set("api", "1");
    embedUrl.searchParams.set("player_id", embedPlayer.id);
    return embedUrl.toString();
  } catch (_) {
    return "";
  }
}

function getPlayableSource(post) {
  const postsToInspect = [post, ...(post.crosspost_parent_list || [])];

  for (const candidate of postsToInspect) {
    const secureMedia = candidate?.secure_media?.reddit_video?.fallback_url;
    const secureMediaHls = candidate?.secure_media?.reddit_video?.hls_url;
    const media = candidate?.media?.reddit_video?.fallback_url;
    const mediaHls = candidate?.media?.reddit_video?.hls_url;
    const preview = candidate?.preview?.reddit_video_preview?.fallback_url;
    const directMp4 =
      typeof candidate?.url_overridden_by_dest === "string" &&
      candidate.url_overridden_by_dest.includes(".mp4")
        ? candidate.url_overridden_by_dest
        : "";

    const url = secureMedia || media || preview || directMp4 || secureMediaHls || mediaHls;
    if (url) {
      return { type: "video", url };
    }

    const link = candidate?.url_overridden_by_dest || candidate?.url || "";
    const youtubeEmbed = parseYouTubeEmbedUrl(link);
    if (youtubeEmbed) {
      return { type: "embed", provider: "youtube", url: youtubeEmbed };
    }

    const vimeoEmbed = parseVimeoEmbedUrl(link);
    if (vimeoEmbed) {
      return { type: "embed", provider: "vimeo", url: vimeoEmbed };
    }
  }

  return null;
}

function toQueueItem(post) {
  return {
    id: post.id,
    title: post.title,
    permalink: `https://reddit.com${post.permalink}`,
    author: post.author,
    subreddit: post.subreddit,
    score: post.score,
    source: getPlayableSource(post)
  };
}

async function fetchPostsForSort(subreddit, sort) {
  const endpoint = `/api/subreddit/${encodeURIComponent(subreddit)}?sort=${encodeURIComponent(
    sort
  )}`;
  const response = await fetch(endpoint);

  if (!response.ok) {
    throw new Error(`API returned ${response.status}`);
  }

  const data = await response.json();
  return data?.data?.children?.map((child) => child.data) || [];
}

async function fetchSubredditVideos(subreddit, sort) {
  const sorts = sort === "mixed" ? ["hot", "new", "top"] : [sort];
  const allPosts = [];

  for (const sort of sorts) {
    const posts = await fetchPostsForSort(subreddit, sort);
    allPosts.push(...posts);
  }

  const seenIds = new Set();
  const videos = [];

  for (const post of allPosts) {
    if (!post?.id || seenIds.has(post.id)) {
      continue;
    }
    seenIds.add(post.id);

    const item = toQueueItem(post);
    if (item.source?.url) {
      videos.push(item);
    }
  }

  return videos;
}

function renderQueue() {
  queueEl.innerHTML = "";

  playlist.forEach((item, index) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.title;

    if (index === currentIndex) {
      button.classList.add("current");
    }

    button.addEventListener("click", () => playAt(index));

    li.appendChild(button);
    queueEl.appendChild(li);
  });
}

function playAt(index) {
  if (index < 0 || index >= playlist.length) {
    return;
  }

  currentIndex = index;
  const item = playlist[index];

  if (item.source.type === "video") {
    showVideoPlayer(item.source.url);
  } else {
    showEmbedPlayer(item.source);
    setStatus(
      `Showing embedded video ${index + 1} of ${playlist.length} from r/${currentSubreddit} (${currentSort})`
    );
  }

  titleEl.textContent = item.title;
  infoEl.textContent = `r/${item.subreddit} • u/${item.author} • ${item.score} upvotes`;
  if (item.source.type === "video") {
    setStatus(
      `Playing ${index + 1} of ${playlist.length} from r/${currentSubreddit} (${currentSort})`
    );
  }
  renderQueue();
}

function playNext() {
  if (!playlist.length) {
    return;
  }

  const nextIndex = (currentIndex + 1) % playlist.length;
  playAt(nextIndex);
}

function playPrevious() {
  if (!playlist.length) {
    return;
  }

  const prevIndex = (currentIndex - 1 + playlist.length) % playlist.length;
  playAt(prevIndex);
}

async function loadSubreddit(subreddit) {
  currentSubreddit = subreddit;
  currentSort = sortInput.value;
  setStatus(`Loading ${currentSort} videos from r/${subreddit}...`);
  form.querySelector("button").disabled = true;

  try {
    const videos = await fetchSubredditVideos(subreddit, currentSort);

    if (!videos.length) {
      playlist = [];
      currentIndex = -1;
      resetPlayerView();
      titleEl.textContent = "No playable videos found";
      infoEl.textContent = `Try another subreddit. r/${subreddit} has no playable posts in ${currentSort}.`;
      renderQueue();
      setStatus(`No ${currentSort} videos found in r/${subreddit}.`);
      return;
    }

    playlist = videos;
    playAt(0);
  } catch (error) {
    playlist = [];
    currentIndex = -1;
    resetPlayerView();
    titleEl.textContent = "Failed to load subreddit";
    infoEl.textContent = "Check the subreddit name and try again.";
    renderQueue();
    setStatus(`Error: ${error.message}`);
  } finally {
    form.querySelector("button").disabled = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = sanitizeSubreddit(subredditInput.value);

  if (!value || !/^[A-Za-z0-9_]+$/.test(value)) {
    setStatus("Use only letters, numbers, and underscores for subreddit names.");
    return;
  }

  loadSubreddit(value);
});

nextButton.addEventListener("click", playNext);
prevButton.addEventListener("click", playPrevious);
player.addEventListener("ended", autoAdvanceNext);

embedPlayer.addEventListener("load", () => {
  if (currentEmbedProvider === "youtube") {
    // Required handshake for some YouTube embeds to start sending state messages.
    embedPlayer.contentWindow?.postMessage(
      JSON.stringify({
        event: "listening",
        id: embedPlayer.id,
        channel: "widget"
      }),
      "https://www.youtube.com"
    );

    embedPlayer.contentWindow?.postMessage(
      JSON.stringify({
        event: "command",
        func: "addEventListener",
        args: ["onStateChange"]
      }),
      "https://www.youtube.com"
    );
  }

  if (currentEmbedProvider === "vimeo") {
    embedPlayer.contentWindow?.postMessage(
      JSON.stringify({
        method: "addEventListener",
        value: "ended"
      }),
      "https://player.vimeo.com"
    );
  }
});

window.addEventListener("message", (event) => {
  if (!shouldAutoAdvance()) {
    return;
  }

  const allowedOrigins = new Set([
    "https://www.youtube.com",
    "https://www.youtube-nocookie.com",
    "https://player.vimeo.com"
  ]);

  if (!allowedOrigins.has(event.origin)) {
    return;
  }

  let payload = event.data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch (_) {
      return;
    }
  }

  if (event.origin.includes("youtube")) {
    const stateFromOnStateChange =
      payload?.event === "onStateChange" ? Number(payload?.info) : null;
    const stateFromInfoDelivery =
      payload?.event === "infoDelivery" && payload?.info?.playerState != null
        ? Number(payload.info.playerState)
        : null;
    const state =
      stateFromOnStateChange != null ? stateFromOnStateChange : stateFromInfoDelivery;

    if (state == null) {
      return;
    }

    // Advance only on a real transition to ENDED state (0).
    if (state === 0 && lastYouTubeState !== 0) {
      autoAdvanceNext();
    }
    lastYouTubeState = state;
    return;
  }

  if (event.origin === "https://player.vimeo.com" && payload?.event === "ended") {
    autoAdvanceNext();
  }
});

loadSubreddit(currentSubreddit);
