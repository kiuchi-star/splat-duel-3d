/**
 * js/field.js
 * SAND DUEL 3D 軽量＆チカチカ防止・立体フィールド＆ギミックモジュール
 * ・元のアリーナ並みの軽快な描画負荷＆Z-fighting（チカチカ）完全解消
 * ・一定時間膨らむスポンジ（8秒キープ後に縮小）
 * ・一定時間上昇＆キープするプロペラリフト（6秒キープ後に下降）
 * ・傾斜スロープ ＆ 金網ブリッジ
 */
(function (global) {
    'use strict';

    const ARENA_W = 38;
    const ARENA_D = 42;

    function create(scene, TEAM_CONFIG, TEAM_CYAN, TEAM_MAGENTA, sfx, onToast) {
        const paintSurfaces = [];
        const solidBlocks = [];
        const ramps = [];
        const grates = [];
        const sponges = [];
        const propellerLifts = [];

        function createGrateTexture() {
            const c = document.createElement('canvas');
            c.width = 128;
            c.height = 128;
            const ctx = c.getContext('2d');
            ctx.clearRect(0, 0, 128, 128);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 8;
            ctx.strokeRect(4, 4, 120, 120);
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            for (let i = -128; i <= 256; i += 24) {
                ctx.moveTo(i, 0);
                ctx.lineTo(i + 128, 128);
                ctx.moveTo(i, 128);
                ctx.lineTo(i + 128, 0);
            }
            ctx.stroke();
            ctx.fillStyle = '#facc15';
            ctx.fillRect(0, 0, 128, 6);
            ctx.fillRect(0, 122, 128, 6);
            const tex = new THREE.CanvasTexture(c);
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            return tex;
        }

        function createSpongeTexture() {
            const c = document.createElement('canvas');
            c.width = 128;
            c.height = 128;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(0, 0, 128, 128);
            for (let i = 0; i < 65; i++) {
                const x = (i * 47) % 128;
                const y = (i * 83) % 128;
                const r = 2 + (i % 4) * 1.6;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
            }
            const tex = new THREE.CanvasTexture(c);
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            return tex;
        }

        function fillSpawnCirclesOnMainFloor(surface) {
            if (!surface || surface.style !== 'mainFloor') return;
            const radiusWorld = 2.45;
            [TEAM_CYAN, TEAM_MAGENTA].forEach(team => {
                const cfg = TEAM_CONFIG[team];
                const u = (cfg.spawn.x + ARENA_W / 2) / ARENA_W;
                const v = 1 - (cfg.spawn.z + ARENA_D / 2) / ARENA_D;
                const cw = surface.canvas.width;
                const ch = surface.canvas.height;
                const cx = u * cw;
                const cy = (1 - v) * ch;
                const rx = (radiusWorld / surface.width) * cw;
                const ry = (radiusWorld / surface.height) * ch;
                const ctx = surface.ctx;
                ctx.save();
                ctx.fillStyle = cfg.hex;
                ctx.beginPath();
                ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = cfg.grainLight || '#ffffff';
                ctx.lineWidth = 2;
                ctx.stroke();
                ctx.restore();

                const gc = surface.gridCols;
                const gr = surface.gridRows;
                const gu = u * gc;
                const gv = (1 - v) * gr;
                const grx = (radiusWorld / surface.width) * gc;
                const gry = (radiusWorld / surface.height) * gr;
                const c0 = Math.max(0, Math.floor(gu - grx));
                const c1 = Math.min(gc - 1, Math.ceil(gu + grx));
                const r0 = Math.max(0, Math.floor(gv - gry));
                const r1 = Math.min(gr - 1, Math.ceil(gv + gry));
                for (let r = r0; r <= r1; r++) {
                    for (let c = c0; c <= c1; c++) {
                        const dx = (c + 0.5 - gu) / Math.max(0.001, grx);
                        const dy = (r + 0.5 - gv) / Math.max(0.001, gry);
                        if (dx * dx + dy * dy <= 1.05) {
                            surface.grid[r * gc + c] = team;
                        }
                    }
                }
            });
            surface.texture.needsUpdate = true;
        }

        function createPaintableSurface(width, height, style = 'deck') {
            const pxPerUnit = style === 'mainFloor' ? 12 : 14;
            const cw = Math.max(64, Math.min(512, Math.round(width * pxPerUnit)));
            const ch = Math.max(64, Math.min(512, Math.round(height * pxPerUnit)));

            const canvas = document.createElement('canvas');
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext('2d');

            const gCols = Math.max(4, Math.round(width * 2));
            const gRows = Math.max(4, Math.round(height * 2));
            const grid = new Uint8Array(gCols * gRows);

            const texture = new THREE.CanvasTexture(canvas);
            texture.wrapS = THREE.ClampToEdgeWrapping;
            texture.wrapT = THREE.ClampToEdgeWrapping;

            const surf = {
                width,
                height,
                isFloor: style !== 'wall',
                style,
                canvas,
                ctx,
                texture,
                gridCols: gCols,
                gridRows: gRows,
                grid,
                mesh: null,
                normal: new THREE.Vector3(0, 1, 0),
                reset() {
                    this.grid.fill(0);
                    const c = this.ctx;
                    if (style === 'mainFloor') {
                        c.fillStyle = '#273449';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = 'rgba(255,255,255,0.08)';
                        c.lineWidth = 1.5;
                        const sx = cw / Math.max(1, Math.round(width / 2));
                        const sy = ch / Math.max(1, Math.round(height / 2));
                        c.beginPath();
                        for (let x = 0; x <= cw; x += sx) { c.moveTo(x, 0); c.lineTo(x, ch); }
                        for (let y = 0; y <= ch; y += sy) { c.moveTo(0, y); c.lineTo(cw, y); }
                        c.stroke();
                        c.fillStyle = 'rgba(0, 229, 255, 0.28)';
                        c.fillRect(cw * 0.1, ch * 0.82, cw * 0.8, 5);
                        c.fillStyle = 'rgba(255, 46, 147, 0.28)';
                        c.fillRect(cw * 0.1, ch * 0.17, cw * 0.8, 5);
                    } else if (style === 'ramp') {
                        c.fillStyle = '#334155';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = 'rgba(250, 204, 21, 0.35)';
                        c.lineWidth = Math.max(2, cw * 0.04);
                        for (let y = ch * 0.25; y < ch * 0.9; y += ch * 0.3) {
                            c.beginPath();
                            c.moveTo(cw * 0.24, y + ch * 0.07);
                            c.lineTo(cw * 0.5, y - ch * 0.04);
                            c.lineTo(cw * 0.76, y + ch * 0.07);
                            c.stroke();
                        }
                    } else if (style === 'lift') {
                        c.fillStyle = '#334155';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = '#facc15';
                        c.lineWidth = 6;
                        c.strokeRect(3, 3, cw - 6, ch - 6);
                    } else if (style === 'wall') {
                        c.fillStyle = '#3b4c66';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = 'rgba(255,255,255,0.12)';
                        c.lineWidth = 1.5;
                        for (let y = ch * 0.33; y < ch; y += ch * 0.33) {
                            c.beginPath();
                            c.moveTo(0, y);
                            c.lineTo(cw, y);
                            c.stroke();
                        }
                    } else {
                        c.fillStyle = '#2d3b52';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = 'rgba(255,255,255,0.10)';
                        c.lineWidth = 2;
                        c.strokeRect(1, 1, cw - 2, ch - 2);
                    }
                    if (style === 'mainFloor') {
                        fillSpawnCirclesOnMainFloor(this);
                    }
                    this.texture.needsUpdate = true;
                }
            };
            surf.reset();
            paintSurfaces.push(surf);
            return surf;
        }

        function paintOnSurface(surface, u, v, radiusWorld, team) {
            if (!surface || u < -0.1 || u > 1.1 || v < -0.1 || v > 1.1) return;
            const cfg = TEAM_CONFIG[team];
            if (!cfg) return;

            const cw = surface.canvas.width;
            const ch = surface.canvas.height;
            const cx = u * cw;
            const cy = (1 - v) * ch;
            const rx = Math.max(2, (radiusWorld / surface.width) * cw);
            const ry = Math.max(2, (radiusWorld / surface.height) * ch);
            const rAvg = (rx + ry) * 0.5;

            const ctx = surface.ctx;
            ctx.save();
            ctx.fillStyle = cfg.hex;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();

            for (let i = 0; i < 4; i++) {
                const ang = (i * 1.57 + (cx + cy) * 0.08) % (Math.PI * 2);
                const dist = rAvg * (0.78 + (i % 2) * 0.2);
                const subR = rAvg * (0.20 + (i % 2) * 0.12);
                ctx.beginPath();
                ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, subR, 0, Math.PI * 2);
                ctx.fill();
            }

            const grainCount = Math.min(18, Math.max(6, Math.round(rAvg * 0.7)));
            for (let i = 0; i < grainCount; i++) {
                const a = Math.random() * Math.PI * 2;
                const d = Math.sqrt(Math.random()) * 0.9;
                const gx = cx + Math.cos(a) * rx * d;
                const gy = cy + Math.sin(a) * ry * d;
                const gs = Math.max(1.0, rAvg * 0.05);
                ctx.fillStyle = (i % 2 === 0) ? (cfg.grainLight || '#fde68a') : (cfg.grainDark || '#78350f');
                ctx.globalAlpha = 0.52;
                ctx.fillRect(gx, gy, gs, gs);
            }
            ctx.globalAlpha = 1.0;
            ctx.restore();
            surface.texture.needsUpdate = true;

            const gc = surface.gridCols;
            const gr = surface.gridRows;
            const gu = u * gc;
            const gv = (1 - v) * gr;
            const grx = (radiusWorld / surface.width) * gc;
            const gry = (radiusWorld / surface.height) * gr;

            const c0 = Math.max(0, Math.floor(gu - grx));
            const c1 = Math.min(gc - 1, Math.ceil(gu + grx));
            const r0 = Math.max(0, Math.floor(gv - gry));
            const r1 = Math.min(gr - 1, Math.ceil(gv + gry));
            for (let r = r0; r <= r1; r++) {
                for (let c = c0; c <= c1; c++) {
                    const dx = (c + 0.5 - gu) / Math.max(0.001, grx);
                    const dy = (r + 0.5 - gv) / Math.max(0.001, gry);
                    if (dx * dx + dy * dy <= 1.08) {
                        surface.grid[r * gc + c] = team;
                    }
                }
            }
            if (surface.style === 'mainFloor') {
                fillSpawnCirclesOnMainFloor(surface);
            }
        }

        function sampleSurfaceInk(surface, u, v) {
            if (!surface || u < 0 || u > 1 || v < 0 || v > 1) return 0;
            const c = Math.min(surface.gridCols - 1, Math.max(0, Math.floor(u * surface.gridCols)));
            const r = Math.min(surface.gridRows - 1, Math.max(0, Math.floor((1 - v) * surface.gridRows)));
            return surface.grid[r * surface.gridCols + c];
        }

        function sampleSurfaceInkWithMargin(surface, u, v, team, marginCells = 1) {
            if (!surface || u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) return false;
            const cc = Math.min(surface.gridCols - 1, Math.max(0, Math.floor(u * surface.gridCols)));
            const cr = Math.min(surface.gridRows - 1, Math.max(0, Math.floor((1 - v) * surface.gridRows)));
            for (let dr = -marginCells; dr <= marginCells; dr++) {
                const rr = cr + dr;
                if (rr < 0 || rr >= surface.gridRows) continue;
                for (let dc = -marginCells; dc <= marginCells; dc++) {
                    const col = cc + dc;
                    if (col < 0 || col >= surface.gridCols) continue;
                    if (surface.grid[rr * surface.gridCols + col] === team) return true;
                }
            }
            return false;
        }

        function addPaintableBlock(x, baseY, height, z, w, d) {
            const topY = baseY + height;
            const group = new THREE.Group();
            group.position.set(x, baseY, z);

            const topSurf = createPaintableSurface(w, d, 'deck');
            topSurf.normal.set(0, 1, 0);
            const topMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, d),
                new THREE.MeshStandardMaterial({ map: topSurf.texture, roughness: 0.45, metalness: 0.05 })
            );
            topMesh.rotation.x = -Math.PI / 2;
            topMesh.position.y = height;
            topMesh.receiveShadow = true;
            topMesh.userData.paintSurface = topSurf;
            topSurf.mesh = topMesh;
            group.add(topMesh);

            const wallDefs = [
                { pw: w, ph: height, pos: [0, height / 2, d / 2], rotY: 0, norm: [0, 0, 1] },
                { pw: w, ph: height, pos: [0, height / 2, -d / 2], rotY: Math.PI, norm: [0, 0, -1] },
                { pw: d, ph: height, pos: [w / 2, height / 2, 0], rotY: Math.PI / 2, norm: [1, 0, 0] },
                { pw: d, ph: height, pos: [-w / 2, height / 2, 0], rotY: -Math.PI / 2, norm: [-1, 0, 0] }
            ];

            const wallSurfaces = [];
            wallDefs.forEach(def => {
                const surf = createPaintableSurface(def.pw, def.ph, 'wall');
                surf.normal.set(def.norm[0], def.norm[1], def.norm[2]);
                const m = new THREE.Mesh(
                    new THREE.PlaneGeometry(def.pw, def.ph),
                    new THREE.MeshStandardMaterial({ map: surf.texture, roughness: 0.5, metalness: 0.04 })
                );
                m.position.set(def.pos[0], def.pos[1], def.pos[2]);
                m.rotation.y = def.rotY;
                m.receiveShadow = true;
                m.userData.paintSurface = surf;
                surf.mesh = m;
                group.add(m);
                wallSurfaces.push({
                    surf,
                    normal: new THREE.Vector3(def.norm[0], def.norm[1], def.norm[2]),
                    pw: def.pw,
                    ph: def.ph,
                    baseY,
                    worldCenter: new THREE.Vector3(x + def.pos[0], baseY + def.pos[1], z + def.pos[2])
                });
            });

            scene.add(group);
            solidBlocks.push({
                minX: x - w / 2, maxX: x + w / 2,
                minY: baseY, maxY: topY,
                minZ: z - d / 2, maxZ: z + d / 2,
                topSurface: topSurf,
                wallSurfaces
            });
        }

        function addPaintableRamp(x, z, w, d, yLow, yHigh, dir) {
            const dy = yHigh - yLow;
            const runLen = (dir === '+z' || dir === '-z') ? d : w;
            const slopeLen = Math.hypot(runLen, dy);
            const angle = Math.atan2(dy, runLen);

            const surf = createPaintableSurface(w, slopeLen, 'ramp');
            const planeMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, slopeLen),
                new THREE.MeshStandardMaterial({ map: surf.texture, roughness: 0.45, side: THREE.DoubleSide })
            );
            planeMesh.position.set(x, (yLow + yHigh) / 2 + 0.02, z);
            if (dir === '-z') {
                planeMesh.rotation.x = -Math.PI / 2 + angle;
            } else if (dir === '+z') {
                planeMesh.rotation.x = -Math.PI / 2 - angle;
                planeMesh.rotation.z = Math.PI;
            }
            planeMesh.receiveShadow = true;
            planeMesh.userData.paintSurface = surf;
            surf.mesh = planeMesh;
            scene.add(planeMesh);

            const shape = new THREE.Shape();
            shape.moveTo(0, 0);
            shape.lineTo(runLen - 0.04, 0);
            shape.lineTo(runLen - 0.04, Math.max(0.05, dy - 0.04));
            shape.closePath();
            const wedge = new THREE.Mesh(
                new THREE.ExtrudeGeometry(shape, { depth: w - 0.12, bevelEnabled: false }),
                new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
            );
            if (dir === '-z') {
                wedge.rotation.y = Math.PI / 2;
                wedge.position.set(x - (w - 0.12) / 2, yLow, z + d / 2 - 0.02);
            } else if (dir === '+z') {
                wedge.rotation.y = -Math.PI / 2;
                wedge.position.set(x + (w - 0.12) / 2, yLow, z - d / 2 + 0.02);
            }
            scene.add(wedge);

            ramps.push({
                minX: x - w / 2, maxX: x + w / 2,
                minZ: z - d / 2, maxZ: z + d / 2,
                yLow, yHigh, dir, surf
            });
        }

        let sharedGrateTex = null;
        function addGrateBridge(x, y, z, w, d) {
            if (!sharedGrateTex) sharedGrateTex = createGrateTexture();
            const tex = sharedGrateTex.clone();
            tex.needsUpdate = true;
            tex.repeat.set(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(d / 2)));

            const mesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, d),
                new THREE.MeshStandardMaterial({
                    map: tex,
                    transparent: true,
                    alphaTest: 0.3,
                    side: THREE.DoubleSide,
                    roughness: 0.4,
                    metalness: 0.6
                })
            );
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set(x, y, z);
            scene.add(mesh);

            grates.push({
                minX: x - w / 2, maxX: x + w / 2,
                minZ: z - d / 2, maxZ: z + d / 2,
                y
            });
        }

        let sharedSpongeTex = null;
        function addSpongeGimmick(x, baseY, z, initialTeam = TEAM_CYAN) {
            if (!sharedSpongeTex) sharedSpongeTex = createSpongeTexture();
            const cfg = TEAM_CONFIG[initialTeam];

            const mat = new THREE.MeshStandardMaterial({
                map: sharedSpongeTex,
                color: cfg.colorInt,
                emissive: cfg.emissiveInt || 0x332200,
                emissiveIntensity: 0.25,
                roughness: 0.85
            });
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
            mesh.receiveShadow = true;

            const basePlate = new THREE.Mesh(
                new THREE.BoxGeometry(2.6, 0.08, 2.6),
                new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
            );
            basePlate.position.set(x, baseY + 0.04, z);
            scene.add(basePlate);

            const spongeObj = {
                x, baseY: baseY + 0.08, z,
                team: initialTeam,
                expandedTimer: 0,
                targetSize: 1.05,
                currentSize: 1.05,
                wobbleVel: 0,
                mesh,
                mat
            };
            mesh.userData.sponge = spongeObj;
            mesh.position.set(x, spongeObj.baseY + spongeObj.currentSize / 2, z);
            mesh.scale.setScalar(spongeObj.currentSize);
            scene.add(mesh);
            sponges.push(spongeObj);
        }

        function hitSponge(sponge, team) {
            if (team === sponge.team) {
                const wasCompact = sponge.expandedTimer <= 0;
                sponge.expandedTimer = 8.0;
                sponge.targetSize = 2.45;
                sponge.wobbleVel = 6.0;
                sfx && sfx.playSubmerge && sfx.playSubmerge(false);
                if (wasCompact) {
                    onToast && onToast('🧽 自陣スポンジが8秒間膨張！', 'info');
                }
            } else {
                // 相手のスポンジは膨らませられないが、射撃でしぼませることができる
                if (sponge.expandedTimer > 0 || sponge.targetSize > 1.1) {
                    sponge.expandedTimer = 0;
                    sponge.targetSize = 1.05;
                    sponge.wobbleVel = -5.5;
                    sfx && sfx.playSubmerge && sfx.playSubmerge(true);
                    onToast && onToast('🧽 相手のスポンジをしぼませた！', 'info');
                }
            }
        }

        function addPropellerLift(x, z, w, d, minY, maxY, ownerTeam = TEAM_CYAN) {
            const cfg = TEAM_CONFIG[ownerTeam];
            const liftGroup = new THREE.Group();
            liftGroup.position.set(x, minY, z);

            const railHeight = maxY - minY + 1.0;
            const rail = new THREE.Mesh(
                new THREE.CylinderGeometry(0.14, 0.14, railHeight, 8),
                new THREE.MeshStandardMaterial({ color: cfg.colorInt, emissive: cfg.emissiveInt || 0x221100, emissiveIntensity: 0.25, metalness: 0.4, roughness: 0.45 })
            );
            rail.position.set(x, minY + railHeight / 2 - 0.2, z);
            scene.add(rail);

            const baseBox = new THREE.Mesh(
                new THREE.BoxGeometry(w, 0.30, d),
                new THREE.MeshStandardMaterial({ color: cfg.colorInt, roughness: 0.55 })
            );
            baseBox.position.y = -0.15;
            liftGroup.add(baseBox);

            const topSurf = createPaintableSurface(w, d, 'lift');
            const topMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, d),
                new THREE.MeshStandardMaterial({ map: topSurf.texture, roughness: 0.45 })
            );
            topMesh.rotation.x = -Math.PI / 2;
            topMesh.position.y = 0.02;
            topMesh.userData.paintSurface = topSurf;
            topSurf.mesh = topMesh;
            liftGroup.add(topMesh);

            const propPost = new THREE.Mesh(
                new THREE.CylinderGeometry(0.12, 0.15, 1.35, 8),
                new THREE.MeshStandardMaterial({ color: cfg.colorInt, emissive: cfg.emissiveInt || 0x221100, emissiveIntensity: 0.3, roughness: 0.4 })
            );
            propPost.position.y = 0.68;
            liftGroup.add(propPost);

            const propHub = new THREE.Group();
            propHub.position.y = 1.38;
            const bladeMat = new THREE.MeshStandardMaterial({ color: cfg.colorInt, emissive: cfg.emissiveInt || 0x221100, emissiveIntensity: 0.4, roughness: 0.3 });
            for (let i = 0; i < 4; i++) {
                const blade = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.07, 0.28), bladeMat);
                blade.rotation.y = (i * Math.PI) / 2;
                blade.position.x = Math.cos((i * Math.PI) / 2) * 0.55;
                blade.position.z = -Math.sin((i * Math.PI) / 2) * 0.55;
                propHub.add(blade);
            }
            liftGroup.add(propHub);

            const hitSphere = new THREE.Mesh(
                new THREE.SphereGeometry(1.15, 8, 8),
                new THREE.MeshBasicMaterial({ visible: false })
            );
            hitSphere.position.y = 1.35;
            liftGroup.add(hitSphere);
            scene.add(liftGroup);

            const liftObj = {
                x, z, w, d,
                minY, maxY,
                team: ownerTeam,
                currentY: minY,
                prevY: minY,
                activeTimer: 0,
                liftGroup,
                propHub,
                hitSphere,
                topSurface: topSurf
            };
            hitSphere.userData.propellerLift = liftObj;
            propellerLifts.push(liftObj);
        }

        function hitPropellerLift(lift, team) {
            // 相手のプロペラは射撃しても何も起きない
            if (team !== lift.team) return;
            const wasDown = lift.activeTimer <= 0;
            lift.activeTimer = 6.0;
            sfx && sfx.playHit && sfx.playHit(false);
            if (wasDown) {
                onToast && onToast('🚁 自陣プロペラリフト起動（6秒間上昇）！', 'info');
            }
        }

        function buildCompactStage() {
            const floorSurf = createPaintableSurface(ARENA_W, ARENA_D, 'mainFloor');
            const floorMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(ARENA_W, ARENA_D),
                new THREE.MeshStandardMaterial({ map: floorSurf.texture, roughness: 0.42, metalness: 0.05 })
            );
            floorMesh.rotation.x = -Math.PI / 2;
            floorMesh.receiveShadow = true;
            floorMesh.userData.paintSurface = floorSurf;
            floorSurf.mesh = floorMesh;
            scene.add(floorMesh);
            scene.userData.mainFloor = floorSurf;

            const hw = ARENA_W / 2;
            const hd = ARENA_D / 2;
            const borderMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
            [
                { x: 0, z: -hd - 0.5, w: ARENA_W + 2, d: 1 },
                { x: 0, z:  hd + 0.5, w: ARENA_W + 2, d: 1 },
                { x: -hw - 0.5, z: 0, w: 1, d: ARENA_D },
                { x:  hw + 0.5, z: 0, w: 1, d: ARENA_D }
            ].forEach(b => {
                const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, 3.0, b.d), borderMat);
                m.position.set(b.x, 1.5, b.z);
                scene.add(m);
            });

            const outerRing = new THREE.Mesh(
                new THREE.TorusGeometry(32, 0.22, 8, 48),
                new THREE.MeshBasicMaterial({ color: 0x1e293b })
            );
            outerRing.rotation.x = Math.PI / 2;
            outerRing.position.y = -0.5;
            scene.add(outerRing);

            addPaintableBlock(0, 0, 1.6, 0, 7.6, 7.6);
            addPaintableBlock(0, 1.6, 1.8, 0, 2.6, 2.6);
            addPaintableRamp(0,  5.8, 3.6, 4.0, 0.0, 1.6, '-z');
            addPaintableRamp(0, -5.8, 3.6, 4.0, 0.0, 1.6, '+z');

            addPaintableBlock(-12.5, 0, 2.6, 0, 4.6, 8.0);
            addPaintableBlock( 12.5, 0, 2.6, 0, 4.6, 8.0);

            addPaintableBlock(-5.5, 0, 1.8,  10.0, 4.2, 2.4);
            addPaintableBlock( 5.5, 0, 1.8,  10.0, 4.2, 2.4);
            addPaintableBlock(-5.5, 0, 1.8, -10.0, 4.2, 2.4);
            addPaintableBlock( 5.5, 0, 1.8, -10.0, 4.2, 2.4);

            addGrateBridge(-7.0, 2.62, 0, 6.4, 2.6);
            addGrateBridge( 7.0, 2.62, 0, 6.4, 2.6);

            addSpongeGimmick(-12.5, 0,  6.2, TEAM_CYAN);
            addSpongeGimmick( 12.5, 0, -6.2, TEAM_MAGENTA);

            addPropellerLift( 12.5,  6.4, 3.2, 3.2, 0.30, 2.65, TEAM_CYAN);
            addPropellerLift(-12.5, -6.4, 3.2, 3.2, 0.30, 2.65, TEAM_MAGENTA);

            [TEAM_CYAN, TEAM_MAGENTA].forEach(team => {
                const cfg = TEAM_CONFIG[team];
                const pad = new THREE.Mesh(
                    new THREE.CylinderGeometry(1.9, 2.1, 0.12, 20),
                    new THREE.MeshStandardMaterial({ color: cfg.colorInt, emissive: cfg.colorInt, emissiveIntensity: 0.35 })
                );
                pad.position.set(cfg.spawn.x, 0.06, cfg.spawn.z);
                scene.add(pad);
            });
        }

        function getRampHeightAt(ramp, x, z) {
            let t = 0;
            if (ramp.dir === '+z') t = (z - ramp.minZ) / (ramp.maxZ - ramp.minZ);
            else if (ramp.dir === '-z') t = (ramp.maxZ - z) / (ramp.maxZ - ramp.minZ);
            t = Math.max(0, Math.min(1, t));
            return ramp.yLow + (ramp.yHigh - ramp.yLow) * t;
        }

        function sampleFloorHeight(x, z, prevY, isSubmerged) {
            let floorH = 0;
            const r = 0.35;
            for (const box of solidBlocks) {
                if (x > box.minX - r && x < box.maxX + r && z > box.minZ - r && z < box.maxZ + r) {
                    if (prevY >= box.maxY - 0.35) floorH = Math.max(floorH, box.maxY);
                }
            }
            for (const rm of ramps) {
                if (x >= rm.minX - 0.15 && x <= rm.maxX + 0.15 && z >= rm.minZ - 0.15 && z <= rm.maxZ + 0.15) {
                    const ry = getRampHeightAt(rm, x, z);
                    if (prevY >= ry - 0.55) floorH = Math.max(floorH, ry);
                }
            }
            if (!isSubmerged) {
                for (const gr of grates) {
                    if (x >= gr.minX - 0.15 && x <= gr.maxX + 0.15 && z >= gr.minZ - 0.15 && z <= gr.maxZ + 0.15) {
                        if (prevY >= gr.y - 0.25) floorH = Math.max(floorH, gr.y);
                    }
                }
            }
            for (const sp of sponges) {
                const half = sp.currentSize / 2;
                const topY = sp.baseY + sp.currentSize;
                if (x > sp.x - half - r && x < sp.x + half + r && z > sp.z - half - r && z < sp.z + half + r) {
                    if (prevY >= topY - 0.4) floorH = Math.max(floorH, topY);
                }
            }
            return floorH;
        }

        function update(dt) {
            for (const sp of sponges) {
                if (sp.expandedTimer > 0) {
                    sp.expandedTimer -= dt;
                    if (sp.expandedTimer <= 0) {
                        sp.expandedTimer = 0;
                        sp.targetSize = 1.05;
                        sp.wobbleVel = -4.0;
                    }
                }
                const diff = sp.targetSize - sp.currentSize;
                sp.wobbleVel += diff * 75 * dt;
                sp.wobbleVel *= Math.exp(-8.5 * dt);
                sp.currentSize = Math.max(0.85, sp.currentSize + sp.wobbleVel * dt);
                sp.mesh.scale.setScalar(sp.currentSize);
                sp.mesh.position.set(sp.x, sp.baseY + sp.currentSize / 2, sp.z);
            }

            for (const lf of propellerLifts) {
                lf.prevY = lf.currentY;
                if (lf.activeTimer > 0) {
                    lf.activeTimer -= dt;
                    lf.propHub.rotation.y += 18.0 * dt;
                    lf.currentY = Math.min(lf.maxY, lf.currentY + 4.2 * dt);
                } else if (lf.currentY > lf.minY) {
                    lf.currentY = Math.max(lf.minY, lf.currentY - 1.5 * dt);
                    lf.propHub.rotation.y -= 2.2 * dt;
                }
                lf.liftGroup.position.y = lf.currentY;
            }
        }

        function resetGimmicks() {
            sponges.forEach((sp, i) => {
                sp.team = i % 2 === 0 ? TEAM_CYAN : TEAM_MAGENTA;
                sp.expandedTimer = 0;
                sp.targetSize = 1.05;
                sp.currentSize = 1.05;
                const cfg = TEAM_CONFIG[sp.team];
                sp.mat.color.setHex(cfg.colorInt);
                sp.mat.emissive.setHex(cfg.emissiveInt || 0x332200);
            });
            propellerLifts.forEach(lf => {
                lf.activeTimer = 0;
                lf.currentY = lf.minY;
                lf.liftGroup.position.y = lf.minY;
            });
        }

        buildCompactStage();

        return {
            ARENA_W,
            ARENA_D,
            paintSurfaces,
            solidBlocks,
            ramps,
            grates,
            sponges,
            propellerLifts,
            paintOnSurface,
            sampleSurfaceInk,
            sampleSurfaceInkWithMargin,
            sampleFloorHeight,
            hitSponge,
            hitPropellerLift,
            update,
            resetGimmicks
        };
    }

    global.SandFieldStage = { create, ARENA_W, ARENA_D };
})(window);
