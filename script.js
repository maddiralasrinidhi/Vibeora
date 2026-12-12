
// ==========================================
// VIBEORA - SUPABASE CONFIGURATION
// ==========================================

const SUPABASE_URL = "https://mmtrnhvrvenndzatkhkl.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_VzCABWY9uMYYpapubsMjrw_al8cOz2G";

const supabaseClient =
  window.supabase &&
  typeof window.supabase.createClient === "function"
    ? window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY
      )
    : null;


// ==========================================
// GLOBAL VARIABLES
// ==========================================

let currentUser = null;

let favorites = JSON.parse(
  localStorage.getItem("vibeoraFavorites") || "[]"
);

let history = JSON.parse(
  localStorage.getItem("vibeoraHistory") || "[]"
);

let currentSong = null;
let player = null;
let currentResults = [];
let currentIndex = 0;

const $ = (id) => document.getElementById(id);


// ==========================================
// LOCAL STORAGE
// ==========================================

function saveLocalData() {
  localStorage.setItem(
    "vibeoraFavorites",
    JSON.stringify(favorites)
  );

  localStorage.setItem(
    "vibeoraHistory",
    JSON.stringify(history)
  );
}


// ==========================================
// ACCOUNT UI
// ==========================================

function showMessage(message) {
  const el = $("accountMessage");

  if (el) {
    el.textContent = message;
  }
}

function updateAccountUI() {
  const status = $("accountStatus");
  const signOut = $("signOutButton");

  if (status) {
    status.textContent = currentUser
      ? `Signed in as ${currentUser.email}`
      : supabaseClient
        ? "Not signed in"
        : "Supabase could not be initialized. Check the library and configuration.";
  }

  if (signOut) {
    signOut.hidden = !currentUser;
  }

  const accountForm = $("accountForm");

  if (accountForm) {
    accountForm.hidden = !!currentUser;
  }
}


// ==========================================
// LOAD USER DATA FROM SUPABASE
// ==========================================

async function loadCloudData() {
  if (!supabaseClient || !currentUser) return;

  try {
    const { data: favData, error: favError } =
      await supabaseClient
        .from("favourites")
        .select("*")
        .eq("user_id", currentUser.id);

    if (favError) {
      showMessage("Favorites error: " + favError.message);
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
      showMessage("History error: " + historyError.message);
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

  } catch (error) {
    console.error("Cloud data error:", error);
    showMessage("Could not load your saved music.");
  }
}


// ==========================================
// SAVE FAVORITES TO SUPABASE
// ==========================================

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

  if (error) {
    showMessage(error.message);
  }
}


async function removeFavoriteFromCloud(videoId) {
  if (!supabaseClient || !currentUser) return;

  const { error } = await supabaseClient
    .from("favourites")
    .delete()
    .eq("user_id", currentUser.id)
    .eq("video_id", videoId);

  if (error) {
    showMessage(error.message);
  }
}


// ==========================================
// SAVE LISTENING HISTORY TO SUPABASE
// ==========================================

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

  if (error) {
    showMessage(error.message);
  }
}


// ==========================================
// SUPABASE AUTHENTICATION INITIALIZATION
// ==========================================

async function initializeSupabaseAuth() {
  if (!supabaseClient) {
    updateAccountUI();
    showMessage(
      "Supabase is unavailable. Check that its CDN library is loaded."
    );
    return;
  }

  try {
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) {
      showMessage(error.message);
      return;
    }

    currentUser = data.session?.user || null;

    updateAccountUI();

    if (currentUser) {
      await loadCloudData();
    }

    supabaseClient.auth.onAuthStateChange(
      (_event, session) => {
        currentUser = session?.user || null;

        updateAccountUI();

        if (currentUser) {
          setTimeout(() => {
            loadCloudData();
          }, 0);
        } else {
          favorites = [];
          history = [];

          saveLocalData();
          updateFavorites();
          updateHistory();
        }
      }
    );

  } catch (error) {
    console.error("Authentication initialization error:", error);
    showMessage("Could not initialize account authentication.");
  }
}


// ==========================================
// SIGN UP
// ==========================================

async function handleAccountSubmit(event) {
  event.preventDefault();

  if (!supabaseClient) {
    showMessage("Supabase is not configured correctly.");
    return;
  }

  const email = $("accountEmail")?.value.trim();
  const password = $("accountPassword")?.value;

  if (!email || !password) {
    showMessage("Enter your email and password.");
    return;
  }

  if (password.length < 8) {
    showMessage("Your password must contain at least 8 characters.");
    return;
  }

  const signupButton = $("signupMode");

  if (signupButton) {
    signupButton.disabled = true;
    signupButton.textContent = "Creating account...";
  }

  try {
    const { data, error } =
      await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin
        }
      });

    if (error) {
      showMessage(error.message);
      return;
    }

    if (data.session) {
      currentUser = data.session.user;
      updateAccountUI();

      await loadCloudData();

      showMessage("Account created successfully!");
    } else {
      showMessage(
        "Account created! Please check your email and confirm your account before logging in."
      );
    }

  } catch (error) {
    console.error("Sign-up error:", error);
    showMessage("Something went wrong during sign-up.");

  } finally {
    if (signupButton) {
      signupButton.disabled = false;
      signupButton.textContent = "Sign Up";
    }
  }
}


// ==========================================
// LOG IN
// ==========================================

async function handleLogin() {
  if (!supabaseClient) {
    showMessage("Supabase is not configured correctly.");
    return;
  }

  const email = $("accountEmail")?.value.trim();
  const password = $("accountPassword")?.value;

  if (!email || !password) {
    showMessage("Enter your email and password.");
    return;
  }

  const loginButton = $("loginButton");

  if (loginButton) {
    loginButton.disabled = true;
    loginButton.textContent = "Logging in...";
  }

  try {
    const { data, error } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (error) {
      showMessage(error.message);
      return;
    }

    currentUser = data.user;

    updateAccountUI();

    await loadCloudData();

    showMessage("Logged in successfully!");

  } catch (error) {
    console.error("Login error:", error);
    showMessage("Something went wrong during login.");

  } finally {
    if (loginButton) {
      loginButton.disabled = false;
      loginButton.textContent = "Log In";
    }
  }
}


// ==========================================
// LOG OUT
// ==========================================

async function signOut() {
  if (!supabaseClient) return;

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showMessage(error.message);
    return;
  }

  currentUser = null;
  updateAccountUI();

  showMessage("Signed out successfully.");
}


// ==========================================
// SONG DATA NORMALIZATION
// ==========================================

function normalizeSong(item) {
  return {
    videoId:
      item.videoId ||
      item.id?.videoId ||
      item.id,

    title:
      item.title ||
      item.snippet?.title ||
      "Unknown title",

    artist:
      item.artist ||
      item.snippet?.channelTitle ||
      "Unknown artist",

    thumbnail:
      item.thumbnail ||
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      ""
  };
}


// ==========================================
// SEARCH SONGS
// ==========================================

async function searchSongs(query) {
  if (!query) return;

  const resultsElement = $("results");

  if (resultsElement) {
    resultsElement.textContent = "Searching...";
  }

  try {
    const response = await fetch(
      `/api/search?q=${encodeURIComponent(query)}`
    );

    if (!response.ok) {
      throw new Error("Search request failed.");
    }

    const data = await response.json();

    currentResults = (
      Array.isArray(data) ? data : data.items || []
    )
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


// ==========================================
// DISPLAY SEARCH RESULTS
// ==========================================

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


// ==========================================
// CREATE SONG CARDS
// ==========================================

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

  playButton.addEventListener("click", () => {
    playSong(song);
  });

  const favoriteButton = document.createElement("button");

  favoriteButton.textContent = isFavorite(song.videoId)
    ? "♥ Remove Favorite"
    : "♡ Favorite";

  favoriteButton.addEventListener("click", async () => {
    await toggleFavorite(song);

    favoriteButton.textContent = isFavorite(song.videoId)
      ? "♥ Remove Favorite"
      : "♡ Favorite";
  });

  card.append(
    image,
    title,
    artist,
    playButton,
    favoriteButton
  );

  return card;
}


// ==========================================
// FAVORITES
// ==========================================

function isFavorite(videoId) {
  return favorites.some(
    song => song.videoId === videoId
  );
}


async function toggleFavorite(song) {
  if (isFavorite(song.videoId)) {
    favorites = favorites.filter(
      item => item.videoId !== song.videoId
    );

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

  if (!favorites.length) {
    container.textContent = "Your favorite songs will appear here.";
    return;
  }

  favorites.forEach(song => {
    container.appendChild(createSongCard(song));
  });
}


// ==========================================
// LISTENING HISTORY
// ==========================================

async function saveToHistory(song) {
  history = history.filter(
    item => item.videoId !== song.videoId
  );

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

  if (!history.length) {
    container.textContent = "Your listening history will appear here.";
    return;
  }

  history.forEach(song => {
    container.appendChild(createSongCard(song));
  });
}


// ==========================================
// MUSIC PLAYER
// ==========================================

function playSong(song) {
  currentSong = song;

  currentIndex = currentResults.findIndex(
    item => item.videoId === song.videoId
  );

  if (
    player &&
    typeof player.loadVideoById === "function"
  ) {
    player.loadVideoById(song.videoId);
  }

  const title = $("playerTitle");

  if (title) {
    title.textContent = song.title;
  }

  const artist = $("playerArtist");

  if (artist) {
    artist.textContent = song.artist;
  }

  saveToHistory(song);
}


function nextSong() {
  if (!currentResults.length) return;

  currentIndex =
    (currentIndex + 1) % currentResults.length;

  playSong(currentResults[currentIndex]);
}


function previousSong() {
  if (!currentResults.length) return;

  currentIndex =
    (currentIndex - 1 + currentResults.length) %
    currentResults.length;

  playSong(currentResults[currentIndex]);
}


// ==========================================
// YOUTUBE IFRAME PLAYER
// ==========================================

window.onYouTubeIframeAPIReady = function () {
  const playerElement = $("youtubePlayer");

  if (!playerElement || !window.YT) return;

  player = new YT.Player("youtubePlayer", {
    height: "0",
    width: "0",
    videoId: "",
    playerVars: {
      playsinline: 1
    }
  });
};


// ==========================================
// INITIALIZE VIBEORA
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

  // Search form
  const searchForm = $("searchForm");

  if (searchForm) {
    searchForm.addEventListener("submit", event => {
      event.preventDefault();

      searchSongs(
        $("searchInput")?.value.trim()
      );
    });
  }


  // Sign-up form
  const accountForm = $("accountForm");

  if (accountForm) {
    accountForm.addEventListener(
      "submit",
      handleAccountSubmit
    );
  }


  // Login button
  const loginButton = $("loginButton");

  if (loginButton) {
    loginButton.addEventListener(
      "click",
      handleLogin
    );
  }


  // Sign-out button
  const signOutButton = $("signOutButton");

  if (signOutButton) {
    signOutButton.addEventListener(
      "click",
      signOut
    );
  }


  // Next song
  const nextButton = $("nextButton");

  if (nextButton) {
    nextButton.addEventListener(
      "click",
      nextSong
    );
  }


  // Previous song
  const previousButton = $("previousButton");

  if (previousButton) {
    previousButton.addEventListener(
      "click",
      previousSong
    );
  }


  // Initial display
  updateFavorites();
  updateHistory();

  // Initialize Supabase
  initializeSupabaseAuth();

});
