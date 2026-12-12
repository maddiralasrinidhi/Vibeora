
const express = require("express");
const dotenv = require("dotenv");
const path = require("path");

// Load environment variables from the root .env file
dotenv.config({
    path: path.join(__dirname, ".env")
});

const app = express();
const PORT = process.env.PORT || 3000;

// Serve the Vibeora homepage
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// Serve website files (CSS, JavaScript, images)
app.use(express.static(__dirname));

// YouTube search endpoint
app.get("/api/search", async (req, res) => {
    try {
        const query = req.query.q;

        if (!query || !query.trim()) {
            return res.status(400).json({
                error: "Please enter a song name."
            });
        }

        const apiKey = process.env.YOUTUBE_API_KEY;

        if (!apiKey) {
            return res.status(500).json({
                error: "YouTube API key is missing."
            });
        }

        const url = new URL(
            "https://www.googleapis.com/youtube/v3/search"
        );

        url.search = new URLSearchParams({
            part: "snippet",
            q: query.trim(),
            type: "video",
            videoCategoryId: "10",
            videoEmbeddable: "true",
            maxResults: "12",
            key: apiKey
        });

        const response = await fetch(url);
        const data = await response.json();

        if (!response.ok) {
            console.error("YouTube API error:", data.error);

            return res.status(response.status).json({
                error: data.error?.message || "YouTube search failed."
            });
        }

        const songs = (data.items || []).map(item => ({
            videoId: item.id.videoId,
            title: item.snippet.title,
            artist: item.snippet.channelTitle,
            thumbnail:
                item.snippet.thumbnails?.medium?.url ||
                item.snippet.thumbnails?.default?.url ||
                ""
        }));

        res.json(songs);

    } catch (error) {
        console.error("Server error:", error);

        res.status(500).json({
            error: "Something went wrong while searching."
        });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`Vibeora running on port ${PORT}`);
});
