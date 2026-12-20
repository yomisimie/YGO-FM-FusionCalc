// The "Read from game" panel: captures the game window, recognises the hand and
// lets the user check it. Sends the confirmed cards as a "hand-read" event.
// Everything happens in the browser, the captured picture is not sent anywhere.
document.addEventListener("alpine:init", () => {
    // Kept out of Alpine's state, because it can't wrap these browser objects
    let video = null;
    let layout = null; // Where the hand was last found, and in what size of picture

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = src;
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                reject(new Error("Could not load " + src));
            };
            document.body.append(script);
        });
    }

    async function shareWindow() {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        stopSharing();
        const newVideo = document.createElement("video");
        newVideo.muted = true;
        newVideo.srcObject = stream;
        stream.getVideoTracks()[0].addEventListener("ended", () => {
            if (video === newVideo) {
                stopSharing();
            }
        });
        video = newVideo;
        await newVideo.play();
    }

    function stopSharing() {
        if (video) {
            video.srcObject.getTracks().forEach((track) => track.stop());
        }
        video = null;
        layout = null;
    }

    async function captureFrame() {
        // Captured pictures arrive with a delay, so the current one can be from just
        // before the click. Give the browser time to catch up.
        await new Promise((resolve) => setTimeout(resolve, 300));
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext("2d", { willReadFrequently: true }).drawImage(video, 0, 0);
        return canvas;
    }

    function readHand(canvas) {
        const image = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        const isSure = (slots) => slots.filter(({ match }) => match && match.sure).length >= 2;

        // The game is usually still where it was the last time
        if (layout && layout.width === image.width && layout.height === image.height) {
            const slots = recogniseHand(image, layout.position);
            if (isSure(slots)) {
                return slots;
            }
        }
        const position = findHand(image);
        layout = position && { position, width: image.width, height: image.height };
        return position && recogniseHand(image, position);
    }

    function cropArt(canvas, area) {
        const crop = document.createElement("canvas");
        crop.width = 164;
        crop.height = 107;
        const width = area.right - area.left;
        const height = area.bottom - area.top;
        crop.getContext("2d").drawImage(canvas, area.left, area.top, width, height, 0, 0, 164, 107);
        return crop.toDataURL();
    }

    Alpine.data("handReader", () => ({
        supported: Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia),
        busy: false,
        sharing: false,
        message: "",
        seen: "", // The captured picture, if no hand was found in it
        slots: [], // { picture, name, sure } for each card to check

        async read(chooseWindow = false) {
            if (this.busy) {
                return;
            }
            this.busy = true;
            this.message = "";
            this.seen = "";
            this.slots = [];
            try {
                if (chooseWindow || !video) {
                    await shareWindow();
                }
                this.message = "Reading your hand...";
                if (typeof cardFingerprints === "undefined") {
                    await loadScript("data/fingerprints.js");
                }
                const canvas = await captureFrame();
                // Let the page show the message first, because this can take a few seconds
                await new Promise((resolve) => setTimeout(resolve, 50));
                const hand = readHand(canvas);
                if (hand) {
                    this.slots = hand.map(({ area, match }) => ({
                        picture: cropArt(canvas, area),
                        name: match ? getCardById(match.cardId).Name : "",
                        sure: Boolean(match && match.sure),
                    }));
                    this.message = "";
                } else {
                    this.message = "No hand found. All five cards have to be visible in the game.";
                    this.seen = canvas.toDataURL();
                }
            } catch (error) {
                // Closing the window picker is not a problem to report
                const cancelled = error.name === "NotAllowedError";
                this.message = cancelled ? "" : "Could not read the game window: " + error.message;
            } finally {
                this.sharing = Boolean(video);
                this.busy = false;
            }
        },

        isValid(slot) {
            return slot.name.trim() === "" || Boolean(getCardByName(slot.name));
        },

        canConfirm() {
            return this.slots.every(this.isValid) && this.slots.some((slot) => slot.name.trim() !== "");
        },

        confirm() {
            this.$dispatch("hand-read", this.slots.map((slot) => getCardByName(slot.name)).filter(Boolean));
            this.slots = [];
        },

        cancel() {
            this.slots = [];
            this.message = "";
        },
    }));
});
