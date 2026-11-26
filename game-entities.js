// ============================================================
// PART 2: GAME ENTITY CLASSES
// game-entities.js  (depends on game-ml.js for SPELLS)
// ============================================================

// ── ParticleSystem ───────────────────────────────────────────
class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  emit(x, y, count, color, spread, speed) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * spread - spread / 2;
      const spd = speed * (0.5 + Math.random());
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 1.0,
        maxLife: 1.0,
        color: color || "#ffffff",
        size: 2 + Math.random() * 3
      });
    }
  }

  emitDirectional(x, y, count, color, angle, speed) {
    for (let i = 0; i < count; i++) {
      const spread = 0.5;
      const a = angle + (Math.random() * spread - spread / 2);
      const spd = speed * (0.6 + Math.random() * 0.4);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.8 + Math.random() * 0.2,
        maxLife: 1.0,
        color,
        size: 1.5 + Math.random() * 2
      });
    }
  }

  update(dt) {
    const dtS = dt / 1000;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dtS * 1.5;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  draw(ctx) {
    ctx.save();
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1.0;
    ctx.restore();
  }
}

// ── ScreenShake ──────────────────────────────────────────────
class ScreenShake {
  constructor() {
    this.intensity = 0;
    this.endTime = 0;
  }

  shake(intensity, duration) {
    this.intensity = intensity;
    this.endTime = Date.now() + duration;
  }

  getOffset() {
    if (Date.now() > this.endTime) return { dx: 0, dy: 0 };
    const remaining = (this.endTime - Date.now()) / 500;
    const mag = this.intensity * Math.min(1, remaining);
    return {
      dx: (Math.random() * 2 - 1) * mag,
      dy: (Math.random() * 2 - 1) * mag
    };
  }
}

// ── Enemy ────────────────────────────────────────────────────
class Enemy {
  constructor(x, y, type, wave) {
    this.x = x;
    this.y = y;
    this.type = type;
    this.wave = wave;
    this.frozen = false;
    this.frozenTimer = 0;
    this.active = true;

    // Wave color tinting
    const waveColors = ["#ff6b35","#ff9500","#ff3333","#c77dff","#7df9ff","#ff6b35"];
    this.waveColor = waveColors[(wave - 1) % waveColors.length];

    switch (type) {
      case "grunt":
        this.maxHp = 60 + wave * 10;
        this.speed = 0.8 + wave * 0.15;
        this.size = 28;
        break;
      case "tank":
        this.maxHp = 120 + wave * 20;
        this.speed = 0.5 + wave * 0.09;
        this.size = 38;
        break;
      case "runner":
        this.maxHp = 30 + wave * 5;
        this.speed = 1.6 + wave * 0.3;
        this.size = 20;
        break;
      default:
        this.maxHp = 60;
        this.speed = 1;
        this.size = 28;
    }
    this.hp = this.maxHp;
    // collision radius for circle checks
    this.radius = this.size * 0.8;
  }

  update(dt) {
    if (this.frozen) {
      this.frozenTimer -= dt;
      if (this.frozenTimer <= 0) {
        this.frozen = false;
        this.frozenTimer = 0;
      }
      return; // frozen enemies don't move
    }
    this.x -= this.speed * (dt / 16);
  }

  draw(ctx) {
    window.drawEnemy(ctx, this);
  }
}

// ── Projectile ───────────────────────────────────────────────
class Projectile {
  constructor(x, y, spellKey, targetAngle = 0) {
    this.x = x;
    this.y = y;
    this.spellKey = spellKey;
    const spell = SPELLS[spellKey];
    this.vx = spell.speed * Math.cos(targetAngle);
    this.vy = spell.speed * Math.sin(targetAngle);
    this.damage = spell.damage;
    this.radius = spell.radius;
    this.piercing = spell.piercing || false;
    this.color = spell.color;
    this.active = true;
    this.hitEnemies = new Set(); // for piercing
  }

  update(dt, canvasWidth, canvasHeight) {
    this.x += this.vx * (dt / 16);
    this.y += this.vy * (dt / 16);
    if (
      this.x > canvasWidth + 50 ||
      this.x < -50 ||
      this.y < -50 ||
      this.y > canvasHeight + 50
    ) {
      this.active = false;
    }
  }

  draw(ctx) {
    window.drawProjectile(ctx, this);
  }
}

console.log("[Entities] game-entities.js loaded ✓");
