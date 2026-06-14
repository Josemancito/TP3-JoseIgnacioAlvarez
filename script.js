const WS_URL = "wss://gamehubmanager.azurewebsites.net/ws";
const GAME_NAME = "Globos Explosivos UCP";

const startBtn = document.getElementById("startBtn");
const resetLocalBtn = document.getElementById("resetLocalBtn");
const saveNameBtn = document.getElementById("saveNameBtn");
const installBtn = document.getElementById("installBtn");
const playerNameInput = document.getElementById("playerName");
const gameZone = document.getElementById("gameZone");
const scoreText = document.getElementById("score");
const timeText = document.getElementById("time");
const poppedText = document.getElementById("popped");
const eventTable = document.getElementById("eventTable");
const rankingList = document.getElementById("rankingList");
const connectionStatus = document.getElementById("connectionStatus");
const networkStatus = document.getElementById("networkStatus");
const pwaStatus = document.getElementById("pwaStatus");
const lastEventText = document.getElementById("lastEvent");

let socket = null;
let score = 0;
let time = 30;
let popped = 0;
let gameActive = false;
let timerInterval = null;
let balloonInterval = null;
let reconnectTimeout = null;
let deferredInstallPrompt = null;

const initialEvents = {
    partidas_iniciadas: 0,
    partidas_finalizadas: 0,
    globos_creados: 0,
    globos_explotados: 0,
    clicks_totales: 0,
    clicks_fallidos: 0,
    puntaje_acumulado: 0,
    eventos_enviados_websocket: 0,
    partidas_offline: 0,
    instalaciones_pwa: 0
};

function getPlayerName() {
    const savedName = localStorage.getItem("ucp_player_name");
    return savedName || "JugadorUCP";
}

function setPlayerName(name) {
    const cleanName = name.trim() || "JugadorUCP";
    localStorage.setItem("ucp_player_name", cleanName);
    playerNameInput.value = cleanName;
}

function getLocalEvents() {
    const stored = localStorage.getItem("ucp_game_events");

    if (!stored) {
        localStorage.setItem("ucp_game_events", JSON.stringify(initialEvents));
        return { ...initialEvents };
    }

    try {
        return { ...initialEvents, ...JSON.parse(stored) };
    } catch (error) {
        localStorage.setItem("ucp_game_events", JSON.stringify(initialEvents));
        return { ...initialEvents };
    }
}

function saveLocalEvents(events) {
    localStorage.setItem("ucp_game_events", JSON.stringify(events));
}

function addLocalEvent(eventName, amount = 1) {
    const events = getLocalEvents();
    events[eventName] = (events[eventName] || 0) + amount;
    saveLocalEvents(events);
    renderLocalEvents();
}

function renderLocalEvents() {
    const events = getLocalEvents();
    eventTable.innerHTML = "";

    Object.entries(events).forEach(([name, value]) => {
        const row = document.createElement("tr");
        row.innerHTML = `<td>${name}</td><td>${value}</td>`;
        eventTable.appendChild(row);
    });
}

function updateConnectionStatus(text, className) {
    connectionStatus.textContent = text;
    connectionStatus.className = "connection";

    if (className) {
        connectionStatus.classList.add(className);
    }
}

function updateNetworkStatus() {
    const online = navigator.onLine;
    networkStatus.textContent = online ? "Online" : "Offline";
    networkStatus.className = online ? "offline-status online" : "offline-status offline";

    if (!online) {
        updateConnectionStatus("Sin internet", "");
        rankingList.innerHTML = "<li>Modo offline: el ranking se actualiza al volver internet.</li>";
    }
}

function connectWebSocket() {
    if (!navigator.onLine) {
        updateConnectionStatus("Sin internet", "");
        return;
    }

    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        return;
    }

    updateConnectionStatus("Conectando", "connecting");
    socket = new WebSocket(WS_URL);

    socket.addEventListener("open", () => {
        updateConnectionStatus("Conectado", "online");
        sendEvent("conexion", score);
    });

    socket.addEventListener("message", (message) => {
        renderRanking(message.data);
    });

    socket.addEventListener("close", () => {
        updateConnectionStatus(navigator.onLine ? "Desconectado" : "Sin internet", "");

        clearTimeout(reconnectTimeout);
        reconnectTimeout = setTimeout(() => {
            if (navigator.onLine && (!socket || socket.readyState === WebSocket.CLOSED)) {
                connectWebSocket();
            }
        }, 3000);
    });

    socket.addEventListener("error", () => {
        updateConnectionStatus("Error WS", "");
    });
}

function sendEvent(eventName, value) {
    const payload = {
        game: GAME_NAME,
        event: eventName,
        player: getPlayerName(),
        value: value
    };

    lastEventText.textContent = JSON.stringify(payload, null, 2);

    if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(payload));
        addLocalEvent("eventos_enviados_websocket");
    }
}

function renderRanking(data) {
    try {
        const ranking = JSON.parse(data);
        rankingList.innerHTML = "";

        if (!Array.isArray(ranking) || ranking.length === 0) {
            rankingList.innerHTML = "<li>Ranking vacío.</li>";
            return;
        }

        ranking
            .sort((a, b) => Number(b.Value || b.value || 0) - Number(a.Value || a.value || 0))
            .slice(0, 5)
            .forEach((item) => {
                const player = item.Player || item.player || "Jugador";
                const value = item.Value || item.value || 0;
                const li = document.createElement("li");
                li.textContent = `${player}: ${value} puntos`;
                rankingList.appendChild(li);
            });
    } catch (error) {
        rankingList.innerHTML = "<li>No se pudo leer el ranking recibido.</li>";
        console.error("Respuesta no válida del servidor:", data);
    }
}

function startGame() {
    if (gameActive) return;

    gameActive = true;
    score = 0;
    time = 30;
    popped = 0;

    scoreText.textContent = score;
    timeText.textContent = time;
    poppedText.textContent = popped;
    gameZone.innerHTML = "";
    startBtn.disabled = true;

    addLocalEvent("partidas_iniciadas");

    if (!navigator.onLine) {
        addLocalEvent("partidas_offline");
    }

    sendEvent("partida_iniciada", score);

    timerInterval = setInterval(() => {
        time--;
        timeText.textContent = time;
        sendEvent("tiempo", time);

        if (time <= 0) {
            finishGame();
        }
    }, 1000);

    balloonInterval = setInterval(createBalloon, 750);
}

function finishGame() {
    gameActive = false;
    startBtn.disabled = false;

    clearInterval(timerInterval);
    clearInterval(balloonInterval);

    gameZone.innerHTML = `<p class="message">Partida finalizada. Puntaje: ${score}</p>`;

    addLocalEvent("partidas_finalizadas");
    addLocalEvent("puntaje_acumulado", score);
    sendEvent("partida_finalizada", score);
}

function createBalloon() {
    if (!gameActive) return;

    const balloon = document.createElement("div");
    balloon.classList.add("balloon");

    const maxX = gameZone.clientWidth - 58;
    const maxY = gameZone.clientHeight - 74;
    const x = Math.floor(Math.random() * maxX);
    const y = Math.floor(Math.random() * maxY);

    balloon.style.left = `${x}px`;
    balloon.style.top = `${y}px`;

    balloon.addEventListener("click", (event) => {
        event.stopPropagation();

        score += 10;
        popped += 1;

        scoreText.textContent = score;
        poppedText.textContent = popped;

        addLocalEvent("globos_explotados");
        sendEvent("globo_explotado", score);

        balloon.remove();
    });

    gameZone.appendChild(balloon);
    addLocalEvent("globos_creados");
    sendEvent("globo_creado", score);

    setTimeout(() => {
        if (balloon.parentElement) {
            balloon.remove();
        }
    }, 1500);
}

function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
        pwaStatus.textContent = "Este navegador no soporta Service Worker.";
        return;
    }

    window.addEventListener("load", async () => {
        try {
            const registration = await navigator.serviceWorker.register("service-worker.js");
            pwaStatus.textContent = `Service Worker activo. Scope: ${registration.scope}`;
        } catch (error) {
            pwaStatus.textContent = "No se pudo registrar el Service Worker. Probá desde HTTPS, GitHub Pages o localhost.";
            console.error("Error al registrar el Service Worker:", error);
        }
    });
}

window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installBtn.disabled = false;
    installBtn.textContent = "Instalar app";
    pwaStatus.textContent = "La app está lista para instalarse.";
});

window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    installBtn.disabled = true;
    installBtn.textContent = "App instalada";
    pwaStatus.textContent = "Aplicación instalada correctamente.";
    addLocalEvent("instalaciones_pwa");
});

installBtn.addEventListener("click", async () => {
    if (!deferredInstallPrompt) {
        pwaStatus.textContent = "Si el botón del navegador muestra Instalar, usalo desde la barra de direcciones.";
        return;
    }

    deferredInstallPrompt.prompt();
    const result = await deferredInstallPrompt.userChoice;

    if (result.outcome === "accepted") {
        pwaStatus.textContent = "Instalación aceptada por el usuario.";
    } else {
        pwaStatus.textContent = "Instalación cancelada por el usuario.";
    }

    deferredInstallPrompt = null;
});

gameZone.addEventListener("click", () => {
    if (!gameActive) return;

    addLocalEvent("clicks_totales");
    addLocalEvent("clicks_fallidos");
    sendEvent("click_fallido", score);
});

saveNameBtn.addEventListener("click", () => {
    setPlayerName(playerNameInput.value);
    sendEvent("nombre_guardado", score);
});

startBtn.addEventListener("click", () => {
    setPlayerName(playerNameInput.value);
    startGame();
});

resetLocalBtn.addEventListener("click", () => {
    localStorage.setItem("ucp_game_events", JSON.stringify(initialEvents));
    renderLocalEvents();
});

window.addEventListener("online", () => {
    updateNetworkStatus();
    connectWebSocket();
});

window.addEventListener("offline", () => {
    updateNetworkStatus();
});

setPlayerName(getPlayerName());
renderLocalEvents();
updateNetworkStatus();
registerServiceWorker();
connectWebSocket();
