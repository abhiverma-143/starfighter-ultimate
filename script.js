const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');


function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    
    // Auto-reposition player to maintain UI/UX consistency
    if (typeof player !== 'undefined') {
        player.x = canvas.width / 2;
        player.y = canvas.height - 180; 
    }
}
window.addEventListener('resize', resize);

// --- DOM ELEMENT REFERENCES (UI & HUD) ---
const uiScore = document.getElementById('scoreVal');
const uiHealth = document.getElementById('healthVal');
const uiLevel = document.getElementById('levelVal');
const highScoreVal = document.getElementById('highScoreVal');
const levelUpMsg = document.getElementById('level-up-msg');
const powerupAlert = document.getElementById('powerup-alert');

// Boss UI Elements
const bossUi = document.getElementById('boss-ui');
const bossHealthFill = document.getElementById('boss-health-fill');
const bossBarBorder = document.getElementById('boss-bar-border');
const bossNameLabel = document.getElementById('boss-name');

// Menu Overlays
const menuStart = document.getElementById('menu-start');
const menuPause = document.getElementById('menu-pause');
const menuGameover = document.getElementById('menu-gameover');

// --- GAME STATE & PROGRESSION VARIABLES ---

/** Load persisted high score from local storage */
let savedData = JSON.parse(localStorage.getItem('neonStarDataV2')) || {};
let highScore = savedData.highScore || 0;
if (highScoreVal) highScoreVal.innerText = highScore;

let gameActive = false, isPaused = false;
let score = 0, health = 100, level = 1, frameCount = 0, shakeAmount = 0; 
let weaponLevel = 1, powerUpTimer = 0;

// Boss Encounter Mechanics
let bossActive = false, boss = null;
let bossCount = 0; 
let nextBossLevel = 3; 

// Leveling System Threshold
let pointsToNextLevel = 150; 

// Weapon Cooldown Management
let lastShotTime = 0;
const FIRE_RATE = 150; // Delay in milliseconds

// --- AUDIO SYSTEM (PROCEDURAL SYNTHESIS) ---
const AudioContext = window.AudioContext || window.webkitAudioContext;
const audioCtx = new AudioContext();
let soundEnabled = true;

// Audio UI Toggle
const soundBtn = document.getElementById('sound-btn-ui');
soundBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    if(soundEnabled) { 
        soundBtn.innerText = '🔊'; 
        soundBtn.classList.remove('muted'); 
        if(audioCtx.state === 'suspended') audioCtx.resume(); 
    } else { 
        soundBtn.innerText = '🔇'; 
        soundBtn.classList.add('muted'); 
    }
});

/**
 * Synthesizes 8-bit style sound effects using the Web Audio API.
 * Avoids the need for external audio files, reducing network load.
 * @param {string} type - The type of sound to play ('laser', 'explosion', etc.)
 */
function playSound(type) {
    if (!soundEnabled || audioCtx.state === 'suspended') return;
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode); 
    gainNode.connect(audioCtx.destination);

    // Dynamic frequency algorithms for various SFX
    if (type === 'laser') {
        osc.type = 'square'; osc.frequency.setValueAtTime(880, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(110, audioCtx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
        osc.start(); osc.stop(audioCtx.currentTime + 0.1);
    } else if (type === 'explosion') {
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(100, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.4);
        gainNode.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);
        osc.start(); osc.stop(audioCtx.currentTime + 0.4);
    } else if (type === 'powerup') {
        osc.type = 'sine'; osc.frequency.setValueAtTime(440, audioCtx.currentTime);
        osc.frequency.linearRampToValueAtTime(880, audioCtx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.3);
        osc.start(); osc.stop(audioCtx.currentTime + 0.3);
    } else if (type === 'bossHit') {
        osc.type = 'square'; osc.frequency.setValueAtTime(150, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.15);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
        osc.start(); osc.stop(audioCtx.currentTime + 0.15);
    } else if (type === 'bossLaser') {
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(300, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(50, audioCtx.currentTime + 0.2);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
        osc.start(); osc.stop(audioCtx.currentTime + 0.2);
    }
}

/** Core Player Object containing physics properties */
const player = {
    x: canvas.width / 2, y: canvas.height - 180,
    width: 60, height: 70, 
    vx: 0, vy: 0, // Velocity parameters
    baseAcceleration: 1.8, friction: 0.85, baseMaxSpeed: 8
};

// Initialize Canvas resolution
resize();

// Arrays holding active game entities
let lasers = [], enemies = [], particles = [], stars = [], nebulas = [], powerUps = [], bossLasers = [];

/**
 * Initializes the Parallax Background (Stars & Nebulas)
 * Creates depth by assigning different speeds based on object size.
 */
for (let i = 0; i < 200; i++) {
    let layer = Math.random();
    let size, speed, color, alpha;
    if (layer < 0.5) { size = Math.random() * 1.5; speed = Math.random() * 0.5 + 0.2; color = '#555588'; alpha = 0.4; } 
    else if (layer < 0.8) { size = Math.random() * 2 + 1; speed = Math.random() * 1.5 + 0.8; color = Math.random() > 0.5 ? '#00f3ff' : '#ff00ff'; alpha = 0.6; } 
    else { size = Math.random() * 3 + 1.5; speed = Math.random() * 3 + 2; color = '#ffffff'; alpha = 0.9; }
    stars.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, size, speed, color, alpha });
}

for (let i = 0; i < 5; i++) {
    nebulas.push({ x: Math.random() * canvas.width, y: Math.random() * canvas.height, radius: Math.random() * 300 + 200, color: Math.random() > 0.5 ? '138, 43, 226' : '0, 191, 255', speed: Math.random() * 0.3 + 0.1 });
}

// --- INPUT HANDLING (KEYBOARD & TOUCH) ---
const keys = { left: false, right: false, up: false, down: false, space: false };

// Keyboard Bindings
window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.up = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.down = true;
    if (e.code === 'Space') keys.space = true;
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.up = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.down = false;
    if (e.code === 'Space') keys.space = false;
});

/**
 * Universal Input Binder for Mobile Touch & Desktop Mouse (Inspector friendly)
 */
const bindControl = (id, keyAction) => {
    const btn = document.getElementById(id);
    if(!btn) return;
    
    // Real Touch Support
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); keyAction(true); }, {passive: false});
    btn.addEventListener('touchend', (e) => { e.preventDefault(); keyAction(false); }, {passive: false});
    
    // Mouse Support for Desktop Fallback
    btn.addEventListener('mousedown', (e) => { keyAction(true); });
    btn.addEventListener('mouseup', (e) => { keyAction(false); });
    btn.addEventListener('mouseleave', (e) => { keyAction(false); });
};

bindControl('btn-left', (val) => keys.left = val);
bindControl('btn-right', (val) => keys.right = val);
bindControl('btn-up', (val) => keys.up = val);
bindControl('btn-down', (val) => keys.down = val);
bindControl('btn-fire', (val) => keys.space = val); 

// --- CORE GAME MECHANICS ---

document.getElementById('pause-btn-ui').addEventListener('click', togglePause);

/** Toggles game engine execution and displays pause menu */
function togglePause() {
    if (!gameActive || health <= 0) return; 
    isPaused = !isPaused;
    if (isPaused) menuPause.classList.add('active'); else menuPause.classList.remove('active');
}

/** Handles camera shake impact effect */
function triggerScreenShake(intensity) { shakeAmount = intensity; }

/** Instantiates laser projectiles based on current weapon level */
function fireLaser() {
    if (!gameActive || isPaused) return;
    const now = Date.now();
    if (now - lastShotTime < FIRE_RATE) return; // Enforce firing cooldown
    lastShotTime = now;
    playSound('laser');
    
    if (weaponLevel === 1) {
        lasers.push({ x: player.x - 22, y: player.y - 10, width: 4, height: 25, speed: 20, color: '#00f3ff' });
        lasers.push({ x: player.x + 22, y: player.y - 10, width: 4, height: 25, speed: 20, color: '#00f3ff' });
    } else { // Overcharged Spread Weapon
        lasers.push({ x: player.x, y: player.y - 25, width: 6, height: 30, speed: 25, color: '#ffff00' }); 
        lasers.push({ x: player.x - 25, y: player.y - 5, width: 4, height: 25, speed: 20, color: '#ffff00' }); 
        lasers.push({ x: player.x + 25, y: player.y - 5, width: 4, height: 25, speed: 20, color: '#ffff00' }); 
    }
}

/** Procedurally generates diverse enemy types (Aliens & Asteroids) */
function spawnEnemy() {
    if(bossActive) return; // Prevent spawning minor enemies during boss fights
    const size = Math.random() * 20 + 20;
    const type = Math.random() > 0.4 ? 'alien' : 'asteroid';
    const numPoints = 5 + Math.floor(Math.random() * 4);
    
    enemies.push({
        x: Math.random() * (canvas.width - size * 2) + size, y: -50,
        size: size, 
        speed: (Math.random() * 2.5) + 2 + (level * 1.2), // Dynamic scaling
        hp: size > 30 ? (2 + Math.floor(level/3)) : (1 + Math.floor(level/4)),
        type: type, angle: 0, rotSpeed: (Math.random() - 0.5) * 0.1,
        
        // Procedural vertex generation for Asteroid polygon shapes
        vertices: type === 'asteroid' ? Array.from({length: numPoints}, (_, i) => {
            let a = (i / numPoints) * Math.PI * 2; let r = size * (0.7 + Math.random() * 0.4);
            return {x: Math.cos(a)*r, y: Math.sin(a)*r};
        }) : []
    });
}

/** Generates health or weapon buff items */
function spawnPowerUp() {
    if(bossActive) return;
    const type = Math.random() > 0.5 ? 'health' : 'weapon';
    powerUps.push({ x: Math.random() * (canvas.width - 40) + 20, y: -30, size: 15, speed: 3 + (level * 0.5), type: type, color: type === 'health' ? '#00ff00' : '#ffff00', angle: 0 });
}

/** Initializes Boss Encounter phase with dynamic scaling */
function spawnBoss() {
    bossActive = true; 
    bossUi.style.display = 'block';
    bossCount++; 

    // Clear existing enemies for cinematic entry
    enemies.forEach(e => createExplosion(e.x, e.y, e.type==='alien' ? '#ff0055' : '#888', 10));
    enemies = [];

    // Boss Stat Scaling
    let maxHP = 150 + (bossCount * 50);
    let colors = ['#ff0055', '#00ff66', '#ffaa00', '#ffffff']; 
    let bossColor = colors[(bossCount - 1) % colors.length];

    // UI Updates
    bossNameLabel.style.color = bossColor;
    bossNameLabel.style.textShadow = `0 0 15px ${bossColor}`;
    bossHealthFill.style.background = bossColor;
    bossHealthFill.style.boxShadow = `0 0 15px ${bossColor}`;
    bossBarBorder.style.borderColor = bossColor;

    boss = {
        x: canvas.width / 2, y: -100, width: 180, height: 80,
        hp: maxHP, maxHp: maxHP, 
        vx: 4 + (bossCount * 0.8), vy: 2, hitFlash: 0, color: bossColor
    };

    playSound('bossHit'); 
    levelUpMsg.innerText = `⚠️ MOTHERSHIP MK-${bossCount} DETECTED ⚠️`;
    levelUpMsg.style.color = bossColor;
    levelUpMsg.classList.add('show'); triggerScreenShake(15);
    setTimeout(() => { levelUpMsg.classList.remove('show'); levelUpMsg.style.color = '#ffaa00'; }, 3000);
}

/** Particle System Generator for Visual FX */
function createExplosion(x, y, color, count = 15) {
    playSound('explosion');
    for (let i = 0; i < count; i++) {
        particles.push({ 
            x: x, y: y, 
            vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10, 
            size: Math.random() * 5 + 2, color: color, life: 1.0 
        });
    }
}

/** Progression Logic: Handles leveling up and Boss triggers */
function checkLevelUp() {
    if (bossActive) return; // Pause progression during boss fights
    
    if (score >= pointsToNextLevel) {
        level++; 
        uiLevel.innerText = level;
        pointsToNextLevel = score + 150; // Set next milestone
        
        if (level === nextBossLevel) {
            spawnBoss();
        } else {
            playSound('powerup');
            levelUpMsg.innerText = `LEVEL ${level}`;
            levelUpMsg.classList.add('show');
            setTimeout(() => levelUpMsg.classList.remove('show'), 2000);
        }
    }
}

/** UI Sync */
function updateHealthUI() {
    uiHealth.innerText = health;
    uiHealth.style.color = '#ffffff';
    setTimeout(() => { uiHealth.style.color = '#ff0055'; }, 200);
}

// --- GAME LIFECYCLE MANAGEMENT ---

/** Initializes/Resets all variables for a new playthrough */
function resetGameState() {
    if(audioCtx.state === 'suspended') audioCtx.resume(); 
    score = 0; health = 100; level = 1; frameCount = 0; weaponLevel = 1; powerUpTimer = 0;
    
    // Hard Reset state
    bossActive = false; boss = null; bossCount = 0; nextBossLevel = 3; pointsToNextLevel = 150;
    bossUi.style.display = 'none';
    
    uiScore.innerText = score; updateHealthUI(); uiLevel.innerText = level;
    lasers = []; enemies = []; particles = []; powerUps = []; bossLasers = [];
    player.x = canvas.width / 2; player.y = canvas.height - 180; player.vx = 0; player.vy = 0;
    powerupAlert.style.opacity = 0;
    gameActive = true; isPaused = false;
}

// Menu Click Bindings
document.getElementById('start-btn').addEventListener('click', () => { menuStart.classList.remove('active'); resetGameState(); animate(); });
document.getElementById('resume-btn').addEventListener('click', togglePause);
document.getElementById('restart-pause-btn').addEventListener('click', () => { menuPause.classList.remove('active'); resetGameState(); });
document.getElementById('restart-over-btn').addEventListener('click', () => { menuGameover.classList.remove('active'); resetGameState(); animate(); });

/** Processes death state and updates High Score persistent storage */
function gameOver() {
    gameActive = false;
    if (score > highScore) {
        highScore = score;
        savedData.highScore = highScore;
        localStorage.setItem('neonStarDataV2', JSON.stringify(savedData));
        if (highScoreVal) highScoreVal.innerText = highScore;
        document.getElementById('finalScoreDisplay').innerHTML = `${score} <br><span style="color:#ffff00; font-size:1.5rem;">NEW HIGH SCORE!</span>`;
    } else {
        document.getElementById('finalScoreDisplay').innerText = score;
    }
    setTimeout(() => { menuGameover.classList.add('active'); }, 500); 
}

/**
 * ============================================================================
 * MAIN GAME LOOP (REQUEST ANIMATION FRAME)
 * Handles Physics, Collision Detection Matrix, and Render Pipeline.
 * ============================================================================
 */
function animate() {
    if (!gameActive) return; // Exit loop if game is over
    requestAnimationFrame(animate);

    // Apply Camera Shake offset
    let dx = 0, dy = 0;
    if (shakeAmount > 0) {
        dx = (Math.random() - 0.5) * shakeAmount; dy = (Math.random() - 0.5) * shakeAmount;
        shakeAmount *= 0.9; if (shakeAmount < 0.5) shakeAmount = 0;
    }

    if (!isPaused) {
        frameCount++;
        
        // Weapon Logic
        if (keys.space) fireLaser();
        if (weaponLevel > 1) { 
            powerUpTimer--; 
            if (powerUpTimer <= 0) { weaponLevel = 1; powerupAlert.style.opacity = 0; } 
        }

        // Parallax Physics Update
        nebulas.forEach(n => { n.y += n.speed + (level * 0.5); if (n.y - n.radius > canvas.height) { n.y = -n.radius; n.x = Math.random() * canvas.width; } });
        stars.forEach(s => { s.y += s.speed + (level * 1.5); if (s.y > canvas.height) { s.y = 0; s.x = Math.random() * canvas.width; } });

        // Player Physics (Acceleration & Friction Model)
        let currentMaxSpeed = player.baseMaxSpeed + (level * 1.2);
        let currentAccel = player.baseAcceleration + (level * 0.2);

        if (keys.left) player.vx -= currentAccel; if (keys.right) player.vx += currentAccel;
        if (keys.up) player.vy -= currentAccel; if (keys.down) player.vy += currentAccel;

        player.vx *= player.friction; player.vy *= player.friction; 
        
        // Clamping to Max Speed
        if (player.vx > currentMaxSpeed) player.vx = currentMaxSpeed; if (player.vx < -currentMaxSpeed) player.vx = -currentMaxSpeed;
        if (player.vy > currentMaxSpeed) player.vy = currentMaxSpeed; if (player.vy < -currentMaxSpeed) player.vy = -currentMaxSpeed;

        player.x += player.vx; player.y += player.vy;
        
        // Edge Constraints (Keep inside viewport)
        if (player.x < player.width/2) { player.x = player.width/2; player.vx = 0; }
        if (player.x > canvas.width - player.width/2) { player.x = canvas.width - player.width/2; player.vx = 0; }
        if (player.y < player.height/2) { player.y = player.height/2; player.vy = 0; } 
        if (player.y > canvas.height - player.height/2) { player.y = canvas.height - player.height/2; player.vy = 0; } 

        // Update Projectiles
        for (let i = lasers.length - 1; i >= 0; i--) {
            lasers[i].y -= lasers[i].speed; if (lasers[i].y < 0) lasers.splice(i, 1);
        }

        // Entity Generation Intervals
        if (frameCount % 600 === 0) spawnPowerUp();
        let spawnRate = Math.max(15, 70 - (level * 6)); 
        if (!bossActive && frameCount % spawnRate === 0) spawnEnemy();

        // Boss Logic Routine
        if (bossActive && boss) {
            if (boss.y < 120) boss.y += boss.vy; // Entry animation
            else {
                boss.x += boss.vx; // Horizontal patrolling
                if (boss.x > canvas.width - boss.width/2 || boss.x < boss.width/2) boss.vx *= -1; 
                
                // Boss Attack Pattern
                if (frameCount % Math.max(30, 90 - (bossCount*10)) === 0) {
                    playSound('bossLaser');
                    bossLasers.push({ x: boss.x, y: boss.y + 40, width: 6, height: 30, speed: 15 + (bossCount*2), color: boss.color }); 
                    bossLasers.push({ x: boss.x - 60, y: boss.y + 20, width: 4, height: 25, speed: 12 + (bossCount*2), color: boss.color }); 
                    bossLasers.push({ x: boss.x + 60, y: boss.y + 20, width: 4, height: 25, speed: 12 + (bossCount*2), color: boss.color }); 
                }
            }
            if(boss.hitFlash > 0) boss.hitFlash--; // Damage visual feedback
            
            // Check Collision: Player Laser -> Boss
            for (let j = lasers.length - 1; j >= 0; j--) {
                let l = lasers[j];
                if (l.x > boss.x - boss.width/2 && l.x < boss.x + boss.width/2 && l.y > boss.y - boss.height/2 && l.y < boss.y + boss.height/2) {
                    boss.hp -= (weaponLevel === 2) ? 1.5 : 1; boss.hitFlash = 5; lasers.splice(j, 1); playSound('bossHit');
                    bossHealthFill.style.width = `${(boss.hp / boss.maxHp) * 100}%`;
                    
                    // Boss Defeated Event
                    if (boss.hp <= 0) {
                        score += 500; uiScore.innerText = score; triggerScreenShake(50);
                        createExplosion(boss.x, boss.y, boss.color, 100); 
                        bossActive = false; boss = null; bossUi.style.display = 'none';
                        
                        level++; // Increment Level Sequence
                        uiLevel.innerText = level;
                        nextBossLevel = level + 3; // Schedule next Boss
                        pointsToNextLevel = score + 150; 
                        
                        levelUpMsg.innerText = "MOTHERSHIP DESTROYED!"; levelUpMsg.classList.add('show');
                        setTimeout(() => { levelUpMsg.classList.remove('show'); }, 3000);
                    }
                    break;
                }
            }
        }

        // Check Collision: Boss Laser -> Player
        for (let i = bossLasers.length - 1; i >= 0; i--) {
            let bl = bossLasers[i]; bl.y += bl.speed;
            if (bl.x > player.x - player.width/2 && bl.x < player.x + player.width/2 && bl.y > player.y - player.height/2 && bl.y < player.y + player.height/2) {
                health -= 10; updateHealthUI(); triggerScreenShake(10);
                createExplosion(player.x, player.y, bl.color, 10);
                bossLasers.splice(i, 1); if (health <= 0) { createExplosion(player.x, player.y, '#00f3ff', 50); gameOver(); }
                continue;
            }
            if (bl.y > canvas.height) bossLasers.splice(i, 1);
        }

        // Check Collision: Player -> PowerUp
        for (let i = powerUps.length - 1; i >= 0; i--) {
            let p = powerUps[i]; p.y += p.speed; p.angle += 0.05; 
            let dist = Math.hypot(player.x - p.x, player.y - p.y);
            if (dist < player.width/2 + p.size) {
                playSound('powerup');
                if (p.type === 'health') { health = Math.min(100, health + 30); updateHealthUI(); createExplosion(p.x, p.y, '#00ff00', 10); } 
                else if (p.type === 'weapon') { weaponLevel = 2; powerUpTimer = 300; powerupAlert.style.opacity = 1; createExplosion(p.x, p.y, '#ffff00', 10); }
                powerUps.splice(i, 1); continue;
            }
            if (p.y > canvas.height + 50) powerUps.splice(i, 1);
        }

        // Check Collision: Entities interactions
        for (let i = enemies.length - 1; i >= 0; i--) {
            let e = enemies[i]; e.y += e.speed;
            
            // Player -> Enemy Collision
            let dist = Math.hypot(player.x - e.x, player.y - e.y);
            if (dist < player.width/2 + e.size - 15) { 
                health -= 10; updateHealthUI(); triggerScreenShake(20); createExplosion(e.x, e.y, e.type === 'alien' ? '#ff0055' : '#888899', 25);
                enemies.splice(i, 1); if (health <= 0) { createExplosion(player.x, player.y, '#00f3ff', 50); gameOver(); }
                continue;
            }
            
            // Laser -> Enemy Collision
            for (let j = lasers.length - 1; j >= 0; j--) {
                let l = lasers[j];
                if (l.x > e.x - e.size && l.x < e.x + e.size && l.y > e.y - e.size && l.y < e.y + e.size) {
                    e.hp -= (weaponLevel === 2) ? 1.5 : 1; lasers.splice(j, 1); 
                    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(e.x, e.y, e.size/2, 0, Math.PI*2); ctx.fill(); // Hit Flash
                    
                    if (e.hp <= 0) {
                        score += 10; uiScore.innerText = score; checkLevelUp();
                        createExplosion(e.x, e.y, e.type === 'alien' ? '#ffaa00' : '#bbbbcc'); triggerScreenShake(e.type === 'asteroid' ? 8 : 4); enemies.splice(i, 1);
                    }
                    break;
                }
            }
            if (e && e.y > canvas.height + 50) enemies.splice(i, 1);
        }

        // Particle Lifetime update
        for (let i = particles.length - 1; i >= 0; i--) {
            let p = particles[i]; p.x += p.vx; p.y += p.vy; p.life -= 0.04;
            if (p.life <= 0) particles.splice(i, 1);
        }
    } // End Game Paused Check

    // --- RENDER PIPELINE ---
    
    ctx.fillStyle = '#020205'; ctx.fillRect(0, 0, canvas.width, canvas.height); // Clear screen
    ctx.save(); ctx.translate(dx, dy); // Apply Shake Offset

    // Render Nebulas
    nebulas.forEach(n => {
        let grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.radius);
        grad.addColorStop(0, `rgba(${n.color}, 0.15)`); grad.addColorStop(1, `rgba(${n.color}, 0)`);
        ctx.fillStyle = grad; ctx.fillRect(n.x - n.radius, n.y - n.radius, n.radius * 2, n.radius * 2);
    });

    // Render Stars (Dynamic Alpha)
    stars.forEach(s => {
        ctx.globalAlpha = s.alpha * (0.5 + Math.random() * 0.5); ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1.0;

    // Render PowerUps
    for (let p of powerUps) {
        ctx.save(); ctx.translate(p.x, p.y);
        ctx.shadowBlur = 20; ctx.shadowColor = p.color; ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.5 + Math.abs(Math.sin(frameCount * 0.1)) * 0.5; ctx.beginPath(); ctx.arc(0, 0, p.size, 0, Math.PI*2); ctx.fill();
        ctx.globalAlpha = 1.0; ctx.shadowBlur = 0; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (p.type === 'health') ctx.fillText('+', 0, 0); else ctx.fillText('⚡', 0, 0);
        ctx.restore();
    }

    // Render Projectiles
    for (let l of lasers) { ctx.shadowBlur = 10; ctx.shadowColor = l.color; ctx.fillStyle = l.color; ctx.fillRect(l.x - l.width/2, l.y, l.width, l.height); }
    ctx.shadowBlur = 0;
    for (let bl of bossLasers) { ctx.shadowBlur = 15; ctx.shadowColor = bl.color; ctx.fillStyle = bl.color; ctx.fillRect(bl.x - bl.width/2, bl.y, bl.width, bl.height); }
    ctx.shadowBlur = 0;

    // Render Boss Object
    if (bossActive && boss) {
        ctx.save(); ctx.translate(boss.x, boss.y);
        if(boss.hitFlash > 0) { ctx.shadowBlur = 30; ctx.shadowColor = '#ffffff'; } else { ctx.shadowBlur = 20; ctx.shadowColor = boss.color; }
        ctx.fillStyle = (boss.hitFlash > 0) ? '#ffffff' : '#110000'; ctx.strokeStyle = boss.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, boss.height/2); ctx.lineTo(boss.width/2, 0); ctx.lineTo(boss.width/3, -boss.height/2); ctx.lineTo(-boss.width/3, -boss.height/2); ctx.lineTo(-boss.width/2, 0); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = boss.color; ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#330011'; ctx.fillRect(-65, 5, 10, 25); ctx.fillRect(55, 5, 10, 25);
        ctx.restore(); ctx.shadowBlur = 0;
    }

    // Render Enemies
    for (let e of enemies) {
        ctx.save(); ctx.translate(e.x, e.y);
        if (e.type === 'alien') {
            ctx.shadowBlur = 15; ctx.shadowColor = '#ff0055'; ctx.fillStyle = '#1a0011'; ctx.strokeStyle = '#ff0055'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(0, e.size); ctx.lineTo(e.size, -e.size); ctx.lineTo(e.size/2, -e.size/2); ctx.lineTo(0, -e.size*0.8); ctx.lineTo(-e.size/2, -e.size/2); ctx.lineTo(-e.size, -e.size); ctx.closePath(); 
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#ffaaaa'; ctx.shadowColor = '#ff0000'; ctx.beginPath(); ctx.arc(0, e.size/4, e.size/4, 0, Math.PI*2); ctx.fill();
        } else if (e.type === 'asteroid') {
            if(!isPaused) e.angle += e.rotSpeed; ctx.rotate(e.angle);
            ctx.shadowBlur = 0; ctx.fillStyle = '#444455'; ctx.strokeStyle = '#222233'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(e.vertices[0].x, e.vertices[0].y);
            for(let i=1; i<e.vertices.length; i++) ctx.lineTo(e.vertices[i].x, e.vertices[i].y);
            ctx.closePath(); ctx.fill(); ctx.stroke();
        } ctx.restore();
    }
    ctx.shadowBlur = 0;

    // Render Particles
    for (let p of particles) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size); }
    ctx.globalAlpha = 1.0;

    // --- Complex Rendering: Player Ship Object ---
    if (health > 0) {
        ctx.translate(player.x, player.y);
        
        let bankAngle = player.vx * 0.02; ctx.rotate(bankAngle); 
        let leftWingScale = 1 + (player.vx * 0.03); let rightWingScale = 1 - (player.vx * 0.03);
        
        if (!isPaused) {
            // Draw Engine Exhaust Plume
            let thrustPower = keys.up ? 35 : 15;
            let flicker = Math.random() * 10;
            let flameColor = (weaponLevel === 2) ? '#ffff00' : '#00f3ff';
            
            ctx.shadowBlur = 20; ctx.shadowColor = flameColor;
            ctx.fillStyle = flameColor;
            ctx.beginPath();
            ctx.moveTo(-12, 15); ctx.lineTo(-4, 15); ctx.lineTo(-8, 15 + thrustPower + flicker);
            ctx.moveTo(4, 15); ctx.lineTo(12, 15); ctx.lineTo(8, 15 + thrustPower + flicker);
            ctx.fill();

            // Inner Core Fire
            ctx.fillStyle = "#fff";
            ctx.beginPath();
            ctx.moveTo(-10, 15); ctx.lineTo(-6, 15); ctx.lineTo(-8, 15 + thrustPower/1.5);
            ctx.moveTo(6, 15); ctx.lineTo(10, 15); ctx.lineTo(8, 15 + thrustPower/1.5);
            ctx.fill();
        }
        
        // Draw Metallic Ship Body
        let bodyGrad = ctx.createLinearGradient(-30, 0, 30, 0);
        bodyGrad.addColorStop(0, '#0a0a0f');
        bodyGrad.addColorStop(0.5, '#2a2a35'); 
        bodyGrad.addColorStop(1, '#0a0a0f');

        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.moveTo(0, -player.height/2 - 15); 
        ctx.lineTo(35 * rightWingScale, 20); 
        ctx.lineTo(15, 10); ctx.lineTo(-15, 10); 
        ctx.lineTo(-35 * leftWingScale, 20); 
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#00f3ff55'; ctx.lineWidth = 1; ctx.stroke();

        // Draw Ship Cockpit Geometry
        ctx.fillStyle = '#001a1a';
        ctx.beginPath();
        ctx.moveTo(0, -25); ctx.lineTo(10, 5); ctx.lineTo(-10, 5);
        ctx.closePath(); ctx.fill();
        
        // Glass Light Reflection Highlight
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-5, -15); ctx.lineTo(2, 0);
        ctx.stroke();

        // Aesthetic Blinking Wing Lights
        let blink = (Math.floor(frameCount / 20) % 2 === 0);
        if(blink) {
            ctx.shadowBlur = 10;
            ctx.fillStyle = '#ff0000'; 
            ctx.beginPath(); ctx.arc(-33 * leftWingScale, 18, 3, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#00ff00'; 
            ctx.beginPath(); ctx.arc(33 * rightWingScale, 18, 3, 0, Math.PI*2); ctx.fill();
        }

        ctx.rotate(-bankAngle);
        ctx.translate(-player.x, -player.y);
    }
    ctx.restore(); 
}