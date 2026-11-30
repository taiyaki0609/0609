const form = document.querySelector("#youtube-form");
const urlInput = document.querySelector("#youtube-url");
const result = document.querySelector("#embed-result");

function getYouTubeVideoId(rawUrl) {
  let url;

  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const allowedHosts = [
    "youtube.com",
    "m.youtube.com",
    "youtu.be"
  ];

  if (!allowedHosts.includes(host)) {
    return null;
  }

  let videoId = null;

  if (host === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0] || null;
  } else if (url.pathname === "/watch") {
    videoId = url.searchParams.get("v");
  } else {
    const match = url.pathname.match(/^\/(?:shorts|embed)\/([a-zA-Z0-9_-]{11})\/?$/);
    videoId = match ? match[1] : null;
  }

  return videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)
    ? videoId
    : null;
}

function showMessage(message, isError = false) {
  result.replaceChildren();

  const paragraph = document.createElement("p");
  paragraph.textContent = message;
  paragraph.setAttribute("role", "status");

  if (isError) {
    paragraph.style.color = "#ff9b9b";
  }

  result.appendChild(paragraph);
}

function showYouTubeVideo(videoId) {
  result.replaceChildren();

  const frame = document.createElement("iframe");
  frame.src = `https://www.youtube-nocookie.com/embed/${videoId}`;
  frame.title = "YouTube video player";
  frame.loading = "lazy";
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
  frame.allowFullscreen = true;
  frame.className = "embed-frame";

  result.appendChild(frame);
}

if (form && urlInput && result) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const videoId = getYouTubeVideoId(urlInput.value.trim());

    if (!videoId) {
      showMessage("YouTubeの動画URLを正しく入力してください。", true);
      return;
    }

    showYouTubeVideo(videoId);
  });
}
