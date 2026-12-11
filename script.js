
const SUPABASE_URL = "https://mmtrnhvrvenndzatkhkl.supabase.co/rest/v1/";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_VzCABWY9uMYYpapubsMjrw_al8cOz2G";

const supabaseClient =
  window.supabase &&
  SUPABASE_URL !== "PASTE_YOUR_SUPABASE_PROJECT_URL_HERE"
    ? window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY
      )
    : null;

let currentUser = null;
let favorites = JSON.parse(localStorage.getItem("vibeoraFavorites") || "[]");
let history = JSON.parse(localStorage.getItem("vibeoraHistory") || "[]");
let currentSong = null;
let player = null;
let currentResults = [];
let currentIndex = 0;

const $ = (id) => document.getElementById(id);

function saveLocalData() {
  localStorage.setItem("vibeoraFavorites", JSON.stringify(favorites));
  localStorage.setItem("vibeoraHistory", JSON.stringify(history));
}

function showMessage(message) {
  const el = $("accountMessage");
  if (el) el.textContent = message;
}

function updateAccountUI() {
  const status = $("accountStatus");
  const signOut = $("signOutButton");

  if (status) {
    status.textContent = currentUser
      ? `Signed in as ${currentUser.email}`
      : supabaseClient
        ? "Not signed in"
        : "Add your Supabase URL and Publishable key to enable accounts.";
  }

  if (signOut) signOut.hidden = !currentUser;
}

async function loadCloudData() {
  if (!supabaseClient || !currentUser) return;

  const { data: favData, error: favError } =
    await supabaseClient
      .from("favourites")
      .select("*")
      .eq("user_id", currentUser.id);

  if (favError) {
    showMessage(favError.message);
    return;
  }

  favorites = (favData || []).map(row => ({
    videoId: row.video_id,
    title: row.title,
    artist: row.artist,
    thumbnail: row.thumbnail
  }));

  const { data: historyData, error: historyError } =
    await supabaseClient
      .from("listening_history")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("played_at", { ascending: false });

  if (historyError) {
    showMessage(historyError.message);
    return;
  }

  history = (historyData || []).map(row => ({
    videoId: row.video_id,
    title: row.title,
    artist: row.artist,
    thumbnail: row.thumbnail
  }));

  saveLocalData();
  updateFavorites();
  updateHistory();
}

async function saveFavoriteToCloud(song) {
  if (!supabaseClient || !currentUser) return;

  const { error } = await supabaseClient
    .from("favourites")
    .upsert({
      user_id: currentUser.id,
      video_id: song.videoId,
      title: song.title,
      artist: song.artist,
      thumbnail: song.thumbnail
    }, {
      onConflict: "user_id,video_id"
    });

  if (error) showMessage(error.message);
}

async function removeFavoriteFromCloud(videoId) {
  if (!supabaseClient || !currentUser) return;

  const { error } = await supabaseClient
    .from("favourites")
    .delete()
    .eq("user_id", currentUser.id)
    .eq("video_id", videoId);

  if (error) showMessage(error.message);
}

async function saveHistoryToCloud(song) {
  if (!supabaseClient || !currentUser) return;

  const { error } = await supabaseClient
    .from("listening_history")
    .insert({
      user_id: currentUser.id,
      video_id: song.videoId,
      title: song.title,
      artist: song.artist,
      thumbnail: song.thumbnail
    });

  if (error) showMessage(error.message);
}

async function initializeSupabaseAuth() {
  if (!supabaseClient) {
    updateAccountUI();
    return;
  }

  const { data } = await supabaseClient.auth.getSession();
  currentUser = data.session?.user || null;
  updateAccountUI();

  if (currentUser) await loadCloudData();

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    updateAccountUI();

    if (currentUser) {
      setTimeout(loadCloudData, 0);
    }
  });
}

async function handleAccountSubmit(event) {
  event.preventDefault();

  if (!supabaseClient) {
    showMessage("Please configure your Supabase URL and Publishable key.");
    return;
  }

  const email = $("accountEmail")?.value.trim();
  const password = $("accountPassword")?.value;
  const displayName = $("displayName")?.value.trim();
  const isSignup = $("signupMode")?.checked;

  if (!email || !password) {
    showMessage("Enter your email and password.");
    return;
  }

  let result;

  if (isSignup) {
    result = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName }
      }
    });
  } else {
    result = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });
  }

  if (result.error) {
    showMessage(result.error.message);
    return;
  }

  showMessage(
    isSignup
      ? "Account created. Check your email to confirm your account."
      : "Signed in successfully."
  );
}

async function signOut() {
  if (!supabaseClient) return;

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showMessage(error.message);
    return;
  }

  currentUser = null;
  updateAccountUI();
  showMessage("Signed out.");
}

function normalizeSong(item) {
  return {
    videoId: item.videoId || item.id?.videoId || item.id,
    title: item.title || item.snippet?.title || "Unknown title",
    artist: item.artist || item.snippet?.channelTitle || "Unknown artist",
    thumbnail: item.thumbnail ||
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      ""
  };
}

async function searchSongs(query) {
  if (!query) return;

  const resultsElement = $("results");
  if (resultsElement) resultsElement.textContent = "Searching...";

  try {
    const response = await fetch(
      `/api/search?q=${encodeURIComponent(query)}`
    );

    if (!response.ok) throw new Error("Search request failed.");

    const data = await response.json();
    currentResults = (Array.isArray(data) ? data : data.items || [])
      .map(normalizeSong)
      .filter(song => song.videoId);

    renderResults(currentResults);
  } catch (error) {
    if (resultsElement) {
      resultsElement.textContent =
        "Could not load songs. Check that the Vibeora server is running.";
    }
    console.error(error);
  }
}

function renderResults(songs) {
  const container = $("results");
  if (!container) return;

  container.innerHTML = "";

  if (!songs.length) {
    container.textContent = "No songs found.";
    return;
  }

  songs.forEach(song => {
    const card = createSongCard(song);
    container.appendChild(card);
  });
}

function createSongCard(song) {
  const card = document.createElement("div");
  card.className = "song-card";

  const image = document.createElement("img");
  image.src = song.thumbnail;
  image.alt = song.title;

  const title = document.createElement("h3");
  title.textContent = song.title;

  const artist = document.createElement("p");
  artist.textContent = song.artist;

  const playButton = document.createElement("button");
  playButton.textContent = "Play";
  playButton.addEventListener("click", () => playSong(song));

  const favoriteButton = document.createElement("button");
  favoriteButton.textContent = isFavorite(song.videoId)
    ? "♥ Remove Favorite"
    : "♡ Favorite";
  favoriteButton.addEventListener("click", () => {
    toggleFavorite(song);
    favoriteButton.textContent = isFavorite(song.videoId)
      ? "♥ Remove Favorite"
      : "♡ Favorite";
  });

  card.append(image, title, artist, playButton, favoriteButton);
  return card;
}

function isFavorite(videoId) {
  return favorites.some(song => song.videoId === videoId);
}

async function toggleFavorite(song) {
  if (isFavorite(song.videoId)) {
    favorites = favorites.filter(item => item.videoId !== song.videoId);
    await removeFavoriteFromCloud(song.videoId);
  } else {
    favorites.unshift(song);
    await saveFavoriteToCloud(song);
  }

  saveLocalData();
  updateFavorites();
}

function updateFavorites() {
  const container = $("favoriteResults");
  if (!container) return;

  container.innerHTML = "";
  favorites.forEach(song => {
    container.appendChild(createSongCard(song));
  });
}

async function saveToHistory(song) {
  history = history.filter(item => item.videoId !== song.videoId);
  history.unshift(song);
  history = history.slice(0, 50);

  saveLocalData();
  updateHistory();
  await saveHistoryToCloud(song);
}

function updateHistory() {
  const container = $("recentResults");
  if (!container) return;

  container.innerHTML = "";
  history.forEach(song => {
    container.appendChild(createSongCard(song));
  });
}

function playSong(song) {
  currentSong = song;
  currentIndex = currentResults.findIndex(
    item => item.videoId === song.videoId
  );

  if (player && typeof player.loadVideoById === "function") {
    player.loadVideoById(song.videoId);
  }

  const title = $("playerTitle");
  if (title) title.textContent = song.title;

  const artist = $("playerArtist");
  if (artist) artist.textContent = song.artist;

  saveToHistory(song);
}

function nextSong() {
  if (!currentResults.length) return;
  currentIndex = (currentIndex + 1) % currentResults.length;
  playSong(currentResults[currentIndex]);
}

function previousSong() {
  if (!currentResults.length) return;
  currentIndex =
    (currentIndex - 1 + currentResults.length) % currentResults.length;
  playSong(currentResults[currentIndex]);
}

window.onYouTubeIframeAPIReady = function () {
  const playerElement = $("youtubePlayer");
  if (!playerElement) return;

  player = new YT.Player("youtubePlayer", {
    height: "0",
    width: "0",
    videoId: "",
    playerVars: {
      playsinline: 1
    }
  });
};

document.addEventListener("DOMContentLoaded", () => {
  const searchForm = $("searchForm");

  if (searchForm) {
    searchForm.addEventListener("submit", event => {
      event.preventDefault();
      searchSongs($("searchInput")?.value.trim());
    });
  }

  const accountForm = $("accountForm");
  if (accountForm) {
    accountForm.addEventListener("submit", handleAccountSubmit);
  }

  const signOutButton = $("signOutButton");
  if (signOutButton) {
    signOutButton.addEventListener("click", signOut);
  }

  const nextButton = $("nextButton");
  if (nextButton) nextButton.addEventListener("click", nextSong);

  const previousButton = $("previousButton");
  if (previousButton) {
    previousButton.addEventListener("click", previousSong);
  }

  updateFavorites();
  updateHistory();
  initializeSupabaseAuth();
});
