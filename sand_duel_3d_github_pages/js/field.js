/**
 * js/field.js
 * SAND DUEL 3D 立体フィールド＆戦術ギミック＆360度背景ジオラマモジュール
 * （傾斜スロープ・金網ブリッジ・膨張スポンジ・プロペラリフト・高架モノレール＆ネオンシティ）
 */
(function (global) {
    'use strict';

    const ARENA_W = 44;
    const ARENA_D = 56;

    function create(scene, TEAM_CONFIG, TEAM_CYAN, TEAM_MAGENTA, sfx, onToast) {
        const paintSurfaces = [];
        const solidBlocks = [];
        const ramps = [];
        const grates = [];
        const sponges = [];
        const propellerLifts = [];
        const animatedDiorama = {
            trains: [],
            searchlights: [],
            beaconLights: [],
            windFlags: []
        };

        // ==================== プロシージャル・ストリートテクスチャ生成 ====================
        function createGraffitiTexture(text, bgColor, accentColor, subText = 'INK YARD // 04') {
            const c = document.createElement('canvas');
            c.width = 512;
            c.height = 256;
            const ctx = c.getContext('2d');

            // コンテナ波板ベース
            ctx.fillStyle = bgColor;
            ctx.fillRect(0, 0, 512, 256);
            for (let x = 0; x < 512; x += 24) {
                ctx.fillStyle = 'rgba(0,0,0,0.16)';
                ctx.fillRect(x, 0, 8, 256);
                ctx.fillStyle = 'rgba(255,255,255,0.06)';
                ctx.fillRect(x + 8, 0, 4, 256);
            }

            // インクスプラッシュ背景
            ctx.fillStyle = accentColor;
            ctx.globalAlpha = 0.85;
            for (let i = 0; i < 12; i++) {
                const sx = 90 + (i * 37) % 340;
                const sy = 50 + ((i * 67) % 150);
                const sr = 16 + (i % 4) * 14;
                ctx.beginPath();
                ctx.arc(sx, sy, sr, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1.0;

            // ハザードストライプ（下部）
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(0, 218, 512, 38);
            ctx.fillStyle = '#facc15';
            for (let x = -40; x < 560; x += 36) {
                ctx.beginPath();
                ctx.moveTo(x, 256);
                ctx.lineTo(x + 18, 256);
                ctx.lineTo(x + 34, 218);
                ctx.lineTo(x + 16, 218);
                ctx.closePath();
                ctx.fill();
            }

            // ストリートタギング風メインロゴ
            ctx.save();
            ctx.translate(256, 124);
            ctx.rotate(-0.07);
            ctx.font = '900 76px "M PLUS Rounded 1c", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineWidth = 14;
            ctx.strokeStyle = '#090d16';
            ctx.strokeText(text, 0, 0);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(text, 0, 0);
            ctx.restore();

            // ステンシルサブ文字
            ctx.font = '900 20px monospace';
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.fillText(subText, 18, 30);

            const tex = new THREE.CanvasTexture(c);
            tex.anisotropy = 4;
            return tex;
        }

        function createGrateTexture() {
            const c = document.createElement('canvas');
            c.width = 256;
            c.height = 256;
            const ctx = c.getContext('2d');
            ctx.clearRect(0, 0, 256, 256);

            // 金属枠
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 14;
            ctx.strokeRect(7, 7, 242, 242);

            // ダイヤモンド金網パターン
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 4;
            const step = 32;
            ctx.beginPath();
            for (let i = -256; i <= 512; i += step) {
                ctx.moveTo(i, 0);
                ctx.lineTo(i + 256, 256);
                ctx.moveTo(i, 256);
                ctx.lineTo(i + 256, 0);
            }
            ctx.stroke();

            // 端のイエローアクセントライン
            ctx.fillStyle = '#facc15';
            ctx.fillRect(0, 0, 256, 10);
            ctx.fillRect(0, 246, 256, 10);

            const tex = new THREE.CanvasTexture(c);
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            return tex;
        }

        function createSpongeTexture() {
            const c = document.createElement('canvas');
            c.width = 256;
            c.height = 256;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(0, 0, 256, 256);
            // スポンジの気泡穴パターン
            for (let i = 0; i < 160; i++) {
                const x = (i * 53) % 256;
                const y = (i * 97) % 256;
                const r = 3 + (i % 6) * 2.1;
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

        function createBillboardTexture(title, subtitle, c1, c2) {
            const c = document.createElement('canvas');
            c.width = 512;
            c.height = 192;
            const ctx = c.getContext('2d');
            const grad = ctx.createLinearGradient(0, 0, 512, 192);
            grad.addColorStop(0, c1);
            grad.addColorStop(1, c2);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, 512, 192);

            // スキャンライン
            ctx.fillStyle = 'rgba(0,0,0,0.18)';
            for (let y = 0; y < 192; y += 6) ctx.fillRect(0, y, 512, 2);

            ctx.font = '900 58px "M PLUS Rounded 1c", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#090d16';
            ctx.fillText(title, 260, 92);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(title, 256, 88);

            ctx.font = '800 22px monospace';
            ctx.fillStyle = '#fef08a';
            ctx.fillText(subtitle, 256, 146);

            return new THREE.CanvasTexture(c);
        }

        // ==================== ペイント可能サーフェス（CanvasTexture） ====================
        function createPaintableSurface(width, height, style = 'floor') {
            const pxPerUnit = style === 'mainFloor' ? 14 : 16;
            const cw = Math.max(64, Math.min(1024, Math.round(width * pxPerUnit)));
            const ch = Math.max(64, Math.min(1024, Math.round(height * pxPerUnit)));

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
            texture.anisotropy = 4;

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
                        // アスファルト＆スケートコート風ベース
                        c.fillStyle = '#253142';
                        c.fillRect(0, 0, cw, ch);

                        // 微細なアスファルト粒子感
                        c.fillStyle = 'rgba(255,255,255,0.03)';
                        for (let i = 0; i < 650; i++) {
                            c.fillRect((i * 73) % cw, (i * 131) % ch, 3, 3);
                        }

                        // コートライン＆中央サークル
                        c.strokeStyle = 'rgba(255,255,255,0.16)';
                        c.lineWidth = 4;
                        c.strokeRect(cw * 0.05, ch * 0.04, cw * 0.90, ch * 0.92);

                        // センターライン
                        c.beginPath();
                        c.moveTo(cw * 0.05, ch * 0.5);
                        c.lineTo(cw * 0.95, ch * 0.5);
                        c.stroke();

                        // 中央ストリートリング
                        c.strokeStyle = 'rgba(250, 204, 21, 0.25)';
                        c.lineWidth = 6;
                        c.beginPath();
                        c.arc(cw * 0.5, ch * 0.5, cw * 0.16, 0, Math.PI * 2);
                        c.stroke();

                        // チーム陣地アクセントライン
                        c.fillStyle = 'rgba(245, 158, 11, 0.24)';
                        c.fillRect(cw * 0.08, ch * 0.84, cw * 0.84, 8);
                        c.fillStyle = 'rgba(225, 29, 72, 0.24)';
                        c.fillRect(cw * 0.08, ch * 0.15, cw * 0.84, 8);

                        // グリッド目地
                        c.strokeStyle = 'rgba(255,255,255,0.06)';
                        c.lineWidth = 1;
                        const sx = cw / Math.round(width / 2);
                        const sy = ch / Math.round(height / 2);
                        c.beginPath();
                        for (let x = 0; x <= cw; x += sx) { c.moveTo(x, 0); c.lineTo(x, ch); }
                        for (let y = 0; y <= ch; y += sy) { c.moveTo(0, y); c.lineTo(cw, y); }
                        c.stroke();
                    } else if (style === 'ramp') {
                        // スロープ専用：矢印シェブロン模様入りコンクリート
                        c.fillStyle = '#334155';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = 'rgba(250, 204, 21, 0.35)';
                        c.lineWidth = Math.max(3, cw * 0.035);
                        for (let y = ch * 0.2; y < ch * 0.9; y += ch * 0.25) {
                            c.beginPath();
                            c.moveTo(cw * 0.22, y + ch * 0.08);
                            c.lineTo(cw * 0.5, y - ch * 0.04);
                            c.lineTo(cw * 0.78, y + ch * 0.08);
                            c.stroke();
                        }
                        c.strokeStyle = 'rgba(255,255,255,0.22)';
                        c.lineWidth = 4;
                        c.strokeRect(2, 2, cw - 4, ch - 4);
                    } else if (style === 'lift') {
                        // リフト床：安全イエロー縁取り
                        c.fillStyle = '#334155';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = '#facc15';
                        c.lineWidth = 10;
                        c.strokeRect(5, 5, cw - 10, ch - 10);
                    } else if (style === 'wall') {
                        // 塗れるコンクリート壁（登れる壁の目印となる横ライン付き）
                        c.fillStyle = '#475569';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = 'rgba(255,255,255,0.14)';
                        c.lineWidth = 2;
                        for (let y = ch * 0.25; y < ch; y += ch * 0.25) {
                            c.beginPath();
                            c.moveTo(0, y);
                            c.lineTo(cw, y);
                            c.stroke();
                        }
                        c.strokeStyle = 'rgba(15,23,42,0.4)';
                        c.lineWidth = 4;
                        c.strokeRect(2, 2, cw - 4, ch - 4);
                    } else {
                        // 高台デッキ床
                        c.fillStyle = '#2e3c52';
                        c.fillRect(0, 0, cw, ch);
                        c.strokeStyle = 'rgba(255,255,255,0.15)';
                        c.lineWidth = 3;
                        c.strokeRect(2, 2, cw - 4, ch - 4);
                        c.strokeStyle = 'rgba(255,255,255,0.07)';
                        c.lineWidth = 1.5;
                        const sx = cw / Math.max(1, Math.round(width / 2));
                        const sy = ch / Math.max(1, Math.round(height / 2));
                        c.beginPath();
                        for (let x = 0; x <= cw; x += sx) { c.moveTo(x, 0); c.lineTo(x, ch); }
                        for (let y = 0; y <= ch; y += sy) { c.moveTo(0, y); c.lineTo(cw, y); }
                        c.stroke();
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
            const rx = Math.max(3, (radiusWorld / surface.width) * cw);
            const ry = Math.max(3, (radiusWorld / surface.height) * ch);
            const rAvg = (rx + ry) * 0.5;

            const ctx = surface.ctx;
            ctx.save();
            ctx.fillStyle = cfg.hex;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();

            // 飛沫しぶき
            for (let i = 0; i < 6; i++) {
                const ang = (i * 1.15 + (cx + cy) * 0.09) % (Math.PI * 2);
                const dist = rAvg * (0.78 + (i % 3) * 0.22);
                const subR = rAvg * (0.18 + (i % 2) * 0.14);
                ctx.beginPath();
                ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, subR, 0, Math.PI * 2);
                ctx.fill();
            }

            // ザラザラした砂粒テクスチャ
            const grainCount = Math.min(26, Math.max(8, Math.round(rAvg * 0.85)));
            for (let i = 0; i < grainCount; i++) {
                const a = Math.random() * Math.PI * 2;
                const d = Math.sqrt(Math.random()) * 0.92;
                const gx = cx + Math.cos(a) * rx * d;
                const gy = cy + Math.sin(a) * ry * d;
                const gs = Math.max(1.1, rAvg * (0.04 + Math.random() * 0.05));
                ctx.fillStyle = (i % 2 === 0) ? (cfg.grainLight || '#fde68a') : (cfg.grainDark || '#78350f');
                ctx.globalAlpha = 0.55;
                ctx.fillRect(gx, gy, gs, gs);
            }
            ctx.globalAlpha = 1.0;
            ctx.restore();
            surface.texture.needsUpdate = true;

            // 論理グリッド更新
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
        }

        function sampleSurfaceInk(surface, u, v) {
            if (!surface || u < 0 || u > 1 || v < 0 || v > 1) return 0;
            const c = Math.min(surface.gridCols - 1, Math.max(0, Math.floor(u * surface.gridCols)));
            const r = Math.min(surface.gridRows - 1, Math.max(0, Math.floor((1 - v) * surface.gridRows)));
            return surface.grid[r * surface.gridCols + c];
        }

        // ==================== 立体フィールドパーツ生成ヘルパー ====================
        /**
         * 塗れる5面立体ブロック（壁登り対応）
         */
        function addPaintableBlock(x, baseY, height, z, w, d, paintableWalls = true) {
            const topY = baseY + height;
            const group = new THREE.Group();
            group.position.set(x, baseY, z);

            // 上面（塗れる床）
            const topSurf = createPaintableSurface(w, d, 'deck');
            topSurf.normal.set(0, 1, 0);
            const topMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, d),
                new THREE.MeshStandardMaterial({ map: topSurf.texture, roughness: 0.30, metalness: 0.08 })
            );
            topMesh.rotation.x = -Math.PI / 2;
            topMesh.position.y = height;
            topMesh.receiveShadow = true;
            topMesh.castShadow = true;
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
            const metalUnpaintMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 });

            wallDefs.forEach(def => {
                if (paintableWalls) {
                    const surf = createPaintableSurface(def.pw, def.ph, 'wall');
                    surf.normal.set(def.norm[0], def.norm[1], def.norm[2]);
                    const m = new THREE.Mesh(
                        new THREE.PlaneGeometry(def.pw, def.ph),
                        new THREE.MeshStandardMaterial({ map: surf.texture, roughness: 0.36, metalness: 0.05 })
                    );
                    m.position.set(def.pos[0], def.pos[1], def.pos[2]);
                    m.rotation.y = def.rotY;
                    m.receiveShadow = true;
                    m.castShadow = true;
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
                } else {
                    const m = new THREE.Mesh(new THREE.PlaneGeometry(def.pw, def.ph), metalUnpaintMat);
                    m.position.set(def.pos[0], def.pos[1], def.pos[2]);
                    m.rotation.y = def.rotY;
                    m.receiveShadow = true;
                    m.castShadow = true;
                    group.add(m);
                }
            });

            // コーナーの鉄骨トリム装飾
            const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.5 });
            const edgeH = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.10, d + 0.08), trimMat);
            edgeH.position.y = height - 0.06;
            group.add(edgeH);

            scene.add(group);
            solidBlocks.push({
                minX: x - w / 2, maxX: x + w / 2,
                minY: baseY, maxY: topY,
                minZ: z - d / 2, maxZ: z + d / 2,
                topSurface: topSurf,
                wallSurfaces
            });
        }

        /**
         * グラフィティ付き貨物コンテナ（上面は塗れる、側面は派手なストリートアート！）
         */
        function addGraffitiContainer(x, baseY, z, w, h, d, label, bgHex, accentHex, subLabel) {
            const group = new THREE.Group();
            group.position.set(x, baseY, z);

            const grafTex = createGraffitiTexture(label, bgHex, accentHex, subLabel);
            const sideMat = new THREE.MeshStandardMaterial({ map: grafTex, roughness: 0.45, metalness: 0.25 });
            const endMat = new THREE.MeshStandardMaterial({ color: bgHex, roughness: 0.5, metalness: 0.35 });

            // 本体（上面は別メッシュで塗れるようにする）
            const body = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.04, d), [
                w >= d ? endMat : sideMat,
                w >= d ? endMat : sideMat,
                endMat,
                endMat,
                w >= d ? sideMat : endMat,
                w >= d ? sideMat : endMat
            ]);
            body.position.y = (h - 0.04) / 2;
            body.castShadow = true;
            body.receiveShadow = true;
            group.add(body);

            // 塗れるコンテナ天面
            const topSurf = createPaintableSurface(w, d, 'deck');
            const topMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, d),
                new THREE.MeshStandardMaterial({ map: topSurf.texture, roughness: 0.32 })
            );
            topMesh.rotation.x = -Math.PI / 2;
            topMesh.position.y = h + 0.01;
            topMesh.receiveShadow = true;
            topMesh.userData.paintSurface = topSurf;
            topSurf.mesh = topMesh;
            group.add(topMesh);

            scene.add(group);
            solidBlocks.push({
                minX: x - w / 2, maxX: x + w / 2,
                minY: baseY, maxY: baseY + h,
                minZ: z - d / 2, maxZ: z + d / 2,
                topSurface: topSurf,
                wallSurfaces: [] // コンテナ側面は塗れない金属壁（戦術的メリハリ！）
            });
        }

        /**
         * 塗れて歩ける傾斜スロープ（ランプ）
         * dir: '+z' (minZが低くmaxZが高い), '-z' (maxZが低くminZが高い), '+x', '-x'
         */
        function addPaintableRamp(x, z, w, d, yLow, yHigh, dir) {
            const dy = yHigh - yLow;
            const runLen = (dir === '+z' || dir === '-z') ? d : w;
            const slopeLen = Math.hypot(runLen, dy);
            const angle = Math.atan2(dy, runLen);

            const surfW = (dir === '+z' || dir === '-z') ? w : slopeLen;
            const surfH = (dir === '+z' || dir === '-z') ? slopeLen : d;
            const surf = createPaintableSurface(surfW, surfH, 'ramp');

            const group = new THREE.Group();
            group.position.set(x, (yLow + yHigh) / 2, z);

            // 傾斜面（塗れる床）
            const planeGeo = new THREE.PlaneGeometry(
                (dir === '+z' || dir === '-z') ? w : slopeLen,
                (dir === '+z' || dir === '-z') ? slopeLen : d
            );
            const planeMesh = new THREE.Mesh(
                planeGeo,
                new THREE.MeshStandardMaterial({ map: surf.texture, roughness: 0.32, side: THREE.DoubleSide })
            );
            planeMesh.rotation.order = 'YXZ';
            if (dir === '-z') {
                // 手前(+Z)から奥(-Z)へ登る
                planeMesh.rotation.x = -Math.PI / 2 + angle;
            } else if (dir === '+z') {
                // 奥(-Z)から手前(+Z)へ登る
                planeMesh.rotation.x = -Math.PI / 2 - angle;
                planeMesh.rotation.z = Math.PI;
            } else if (dir === '+x') {
                planeMesh.rotation.x = -Math.PI / 2;
                planeMesh.rotation.y = 0;
                // X軸方向に傾けるため、いったん子回転を使う
                planeMesh.rotation.set(0, 0, 0);
                const holder = new THREE.Group();
                holder.rotation.z = angle;
                planeMesh.rotation.x = -Math.PI / 2;
                holder.add(planeMesh);
                group.add(holder);
            } else if (dir === '-x') {
                planeMesh.rotation.set(0, 0, 0);
                const holder = new THREE.Group();
                holder.rotation.z = -angle;
                planeMesh.rotation.x = -Math.PI / 2;
                holder.add(planeMesh);
                group.add(holder);
            }

            if (dir === '-z' || dir === '+z') {
                group.add(planeMesh);
            }

            planeMesh.receiveShadow = true;
            planeMesh.castShadow = true;
            planeMesh.userData.paintSurface = surf;
            surf.mesh = planeMesh;

            // スロープ下の三角側面サポート（見た目の厚みと工業感）
            const shape = new THREE.Shape();
            shape.moveTo(0, 0);
            shape.lineTo(runLen, 0);
            shape.lineTo(runLen, dy);
            shape.closePath();
            const extrudeDepth = (dir === '+z' || dir === '-z') ? w - 0.08 : d - 0.08;
            const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: extrudeDepth, bevelEnabled: false });
            const wedgeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.35 });
            const wedge = new THREE.Mesh(wedgeGeo, wedgeMat);
            wedge.castShadow = true;
            wedge.receiveShadow = true;

            if (dir === '+x') {
                wedge.position.set(x - w / 2, yLow, z - extrudeDepth / 2);
            } else if (dir === '-x') {
                wedge.rotation.y = Math.PI;
                wedge.position.set(x + w / 2, yLow, z + extrudeDepth / 2);
            } else if (dir === '-z') {
                wedge.rotation.y = Math.PI / 2;
                wedge.position.set(x - extrudeDepth / 2, yLow, z + d / 2);
            } else if (dir === '+z') {
                wedge.rotation.y = -Math.PI / 2;
                wedge.position.set(x + extrudeDepth / 2, yLow, z - d / 2);
            }
            scene.add(wedge);
            scene.add(group);

            ramps.push({
                minX: x - w / 2, maxX: x + w / 2,
                minZ: z - d / 2, maxZ: z + d / 2,
                yLow, yHigh, dir, surf
            });
        }

        /**
         * 金網ブリッジ（ヒト状態では歩行可・イカ潜伏ですり抜け落下・弾は貫通）
         */
        let sharedGrateTex = null;
        function addGrateBridge(x, y, z, w, d) {
            if (!sharedGrateTex) sharedGrateTex = createGrateTexture();
            const tex = sharedGrateTex.clone();
            tex.needsUpdate = true;
            tex.repeat.set(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(d / 2)));

            const group = new THREE.Group();
            group.position.set(x, y, z);

            const mesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, d),
                new THREE.MeshStandardMaterial({
                    map: tex,
                    transparent: true,
                    alphaTest: 0.25,
                    side: THREE.DoubleSide,
                    roughness: 0.35,
                    metalness: 0.75
                })
            );
            mesh.rotation.x = -Math.PI / 2;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);

            // 左右の軽量金属フレーム
            const frameMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.5 });
            if (w >= d) {
                const f1 = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), frameMat);
                f1.position.set(0, 0, d / 2);
                const f2 = f1.clone(); f2.position.z = -d / 2;
                group.add(f1, f2);
            } else {
                const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, d), frameMat);
                f1.position.set(w / 2, 0, 0);
                const f2 = f1.clone(); f2.position.x = -w / 2;
                group.add(f1, f2);
            }

            scene.add(group);
            grates.push({
                minX: x - w / 2, maxX: x + w / 2,
                minZ: z - d / 2, maxZ: z + d / 2,
                y
            });
        }

        /**
         * インクで膨らむスポンジギミック
         */
        let sharedSpongeTex = null;
        function addSpongeGimmick(x, baseY, z, initialTeam = TEAM_CYAN) {
            if (!sharedSpongeTex) sharedSpongeTex = createSpongeTexture();
            const cfg = TEAM_CONFIG[initialTeam];

            const mat = new THREE.MeshStandardMaterial({
                map: sharedSpongeTex,
                color: cfg.colorInt,
                emissive: cfg.emissiveInt,
                emissiveIntensity: 0.28,
                roughness: 0.85
            });
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            // 台座プレート
            const basePlate = new THREE.Mesh(
                new THREE.BoxGeometry(2.8, 0.12, 2.8),
                new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.6 })
            );
            basePlate.position.set(x, baseY + 0.06, z);
            scene.add(basePlate);

            const spongeObj = {
                x, baseY: baseY + 0.12, z,
                team: initialTeam,
                level: 1,          // 0 (最小 1.0m), 1 (中 1.75m), 2 (最大 2.55m)
                targetSize: 1.45,
                currentSize: 1.45,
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

        function hitSponge(sponge, team, power = 1) {
            if (team === sponge.team) {
                const prevLevel = sponge.level;
                sponge.level = Math.min(2, sponge.level + power);
                if (sponge.level > prevLevel) {
                    sfx && sfx.playSubmerge && sfx.playSubmerge(false);
                    sponge.wobbleVel = 5.5;
                }
            } else {
                sponge.level -= power;
                sfx && sfx.playSubmerge && sfx.playSubmerge(true);
                sponge.wobbleVel = -4.5;
                if (sponge.level < 0) {
                    // 敵インクで最小サイズを下回ると所有チームが反転！
                    sponge.team = team;
                    sponge.level = 1;
                    const cfg = TEAM_CONFIG[team];
                    sponge.mat.color.setHex(cfg.colorInt);
                    sponge.mat.emissive.setHex(cfg.emissiveInt);
                    sfx && sfx.playSubmerge && sfx.playSubmerge(false);
                    sponge.wobbleVel = 6.5;
                    onToast && onToast(`🧽 スポンジが${cfg.name}に反転＆膨張！`, 'info');
                }
            }
            const sizes = [1.0, 1.8, 2.65];
            sponge.targetSize = sizes[sponge.level];
        }

        /**
         * 撃つと上昇するプロペラリフトギミック
         */
        function addPropellerLift(x, z, w, d, minY, maxY) {
            const liftGroup = new THREE.Group();
            liftGroup.position.set(x, minY, z);

            // ガイド支柱（レール）
            const railHeight = maxY - minY + 1.2;
            const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
            const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, railHeight, 12), railMat);
            rail.position.set(x, minY + railHeight / 2 - 0.3, z);
            scene.add(rail);

            // 足場本体（上面は塗れる！）
            const baseBox = new THREE.Mesh(
                new THREE.BoxGeometry(w, 0.36, d),
                new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 })
            );
            baseBox.position.y = -0.18;
            baseBox.castShadow = true;
            baseBox.receiveShadow = true;
            liftGroup.add(baseBox);

            const topSurf = createPaintableSurface(w, d, 'lift');
            const topMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(w, d),
                new THREE.MeshStandardMaterial({ map: topSurf.texture, roughness: 0.3 })
            );
            topMesh.rotation.x = -Math.PI / 2;
            topMesh.position.y = 0.01;
            topMesh.receiveShadow = true;
            topMesh.userData.paintSurface = topSurf;
            topSurf.mesh = topMesh;
            liftGroup.add(topMesh);

            // 回転プロペラユニット（リフト中央に立つ軸＋4枚羽根）
            const propPost = new THREE.Mesh(
                new THREE.CylinderGeometry(0.14, 0.18, 1.5, 10),
                new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.4 })
            );
            propPost.position.y = 0.75;
            liftGroup.add(propPost);

            const propHub = new THREE.Group();
            propHub.position.y = 1.48;
            const hubCore = new THREE.Mesh(
                new THREE.SphereGeometry(0.28, 12, 12),
                new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, emissiveIntensity: 0.3 })
            );
            propHub.add(hubCore);

            const bladeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.25, metalness: 0.3 });
            for (let i = 0; i < 4; i++) {
                const blade = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.32), bladeMat);
                blade.rotation.y = (i * Math.PI) / 2;
                blade.position.x = Math.cos((i * Math.PI) / 2) * 0.6;
                blade.position.z = -Math.sin((i * Math.PI) / 2) * 0.6;
                blade.rotation.x = 0.28;
                propHub.add(blade);
            }
            liftGroup.add(propHub);

            // プロペラ当たり判定用不可視ヒットスフィア
            const hitSphere = new THREE.Mesh(
                new THREE.SphereGeometry(1.15, 10, 10),
                new THREE.MeshBasicMaterial({ visible: false })
            );
            hitSphere.position.y = 1.45;
            liftGroup.add(hitSphere);

            scene.add(liftGroup);

            const liftObj = {
                x, z, w, d,
                minY, maxY,
                currentY: minY,
                prevY: minY,
                spinSpeed: 0,
                liftGroup,
                propHub,
                hitSphere,
                topSurface: topSurf
            };
            hitSphere.userData.propellerLift = liftObj;
            propellerLifts.push(liftObj);
        }

        function hitPropellerLift(lift, boost = 10.0) {
            lift.spinSpeed = Math.min(26.0, lift.spinSpeed + boost);
            sfx && sfx.playHit && sfx.playHit(false);
        }

        // ==================== ストリートプロップ＆クリアガラス遮蔽物 ====================
        function addGlassShield(x, baseY, z, w, h, rotY = 0) {
            const g = new THREE.Group();
            g.position.set(x, baseY, z);
            g.rotation.y = rotY;

            const frameMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.5 });
            const glassMat = new THREE.MeshStandardMaterial({
                color: 0x38bdf8, transparent: true, opacity: 0.26, roughness: 0.1, metalness: 0.2
            });

            const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), glassMat);
            glass.position.y = h / 2;
            g.add(glass);

            const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.14, 0.18), frameMat);
            topBar.position.y = h;
            const postL = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.18), frameMat);
            postL.position.set(-w / 2, h / 2, 0);
            const postR = postL.clone();
            postR.position.x = w / 2;
            g.add(topBar, postL, postR);
            scene.add(g);

            // 簡易当たり判定登録
            const bw = Math.abs(Math.cos(rotY)) > 0.5 ? w : 0.35;
            const bd = Math.abs(Math.cos(rotY)) > 0.5 ? 0.35 : w;
            solidBlocks.push({
                minX: x - bw / 2, maxX: x + bw / 2,
                minY: baseY, maxY: baseY + h,
                minZ: z - bd / 2, maxZ: z + bd / 2,
                topSurface: null,
                wallSurfaces: []
            });
        }

        function addRoadCone(x, y, z) {
            const g = new THREE.Group();
            g.position.set(x, y, z);
            const base = new THREE.Mesh(
                new THREE.BoxGeometry(0.5, 0.08, 0.5),
                new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 })
            );
            base.position.y = 0.04;
            const cone = new THREE.Mesh(
                new THREE.ConeGeometry(0.2, 0.65, 10),
                new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 })
            );
            cone.position.y = 0.38;
            cone.castShadow = true;
            const stripe = new THREE.Mesh(
                new THREE.CylinderGeometry(0.09, 0.13, 0.14, 10),
                new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25 })
            );
            stripe.position.y = 0.42;
            g.add(base, cone, stripe);
            scene.add(g);
        }

        function addStreetLight(x, y, z, colorHex = 0x38bdf8) {
            const g = new THREE.Group();
            g.position.set(x, y, z);
            const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 5.4, 8), poleMat);
            pole.position.y = 2.7;
            pole.castShadow = true;
            const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), poleMat);
            arm.position.set(x > 0 ? -0.6 : 0.6, 5.3, 0);
            const lamp = new THREE.Mesh(
                new THREE.BoxGeometry(0.7, 0.16, 0.32),
                new THREE.MeshBasicMaterial({ color: colorHex })
            );
            lamp.position.set(x > 0 ? -1.1 : 1.1, 5.2, 0);
            g.add(pole, arm, lamp);
            scene.add(g);
        }

        function addFlagGarland(p1, p2) {
            const dist = p1.distanceTo(p2);
            const count = Math.floor(dist / 1.4);
            const colors = [0x00e5ff, 0xff2e7a, 0xfacc15, 0x34d399, 0xf97316];
            // ロープ
            const pts = [];
            for (let i = 0; i <= 12; i++) {
                const t = i / 12;
                const pt = p1.clone().lerp(p2, t);
                pt.y -= Math.sin(t * Math.PI) * 1.15;
                pts.push(pt);
            }
            const line = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints(pts),
                new THREE.LineBasicMaterial({ color: 0x94a3b8 })
            );
            scene.add(line);

            // 三角フラッグ
            const flagGeo = new THREE.ConeGeometry(0.32, 0.62, 3);
            for (let i = 1; i < count; i++) {
                const t = i / count;
                const pt = p1.clone().lerp(p2, t);
                pt.y -= Math.sin(t * Math.PI) * 1.15 + 0.32;
                const flag = new THREE.Mesh(
                    flagGeo,
                    new THREE.MeshStandardMaterial({
                        color: colors[i % colors.length],
                        emissive: colors[i % colors.length],
                        emissiveIntensity: 0.2,
                        side: THREE.DoubleSide
                    })
                );
                flag.position.copy(pt);
                flag.rotation.x = Math.PI;
                scene.add(flag);
                animatedDiorama.windFlags.push({ mesh: flag, phase: i * 0.7 });
            }
        }

        function addOverheadTrussArch(z) {
            const mat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.3 });
            const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.6, 10.5, 0.6), mat);
            leftP.position.set(-ARENA_W / 2 - 0.5, 5.25, z);
            const rightP = leftP.clone();
            rightP.position.x = ARENA_W / 2 + 0.5;
            const beam = new THREE.Mesh(new THREE.BoxGeometry(ARENA_W + 1.8, 0.75, 0.75), mat);
            beam.position.set(0, 10.2, z);

            // ネオンライン装飾
            const neon = new THREE.Mesh(
                new THREE.BoxGeometry(ARENA_W - 4, 0.14, 0.82),
                new THREE.MeshBasicMaterial({ color: z >= 0 ? 0x00e5ff : 0xff2e7a })
            );
            neon.position.set(0, 10.2, z);
            scene.add(leftP, rightP, beam, neon);
        }

        // ==================== 360度背景ジオラマ構築（高架モノレール・クレーン・ネオンシティ） ====================
        function buildBackgroundDiorama() {
            const dioramaGroup = new THREE.Group();

            // 1. 周囲の湾岸コンクリート＆水面ベース
            const ground = new THREE.Mesh(
                new THREE.PlaneGeometry(360, 360),
                new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.85, metalness: 0.1 })
            );
            ground.rotation.x = -Math.PI / 2;
            ground.position.y = -0.35;
            dioramaGroup.add(ground);

            // アリーナ外周の工業フェンス＆発光ライン
            const fenceMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
            const borders = [
                { x: 0, z: -ARENA_D / 2 - 0.5, w: ARENA_W + 2, d: 1.0, col: 0xff2e7a },
                { x: 0, z: ARENA_D / 2 + 0.5, w: ARENA_W + 2, d: 1.0, col: 0x00e5ff },
                { x: -ARENA_W / 2 - 0.5, z: 0, w: 1.0, d: ARENA_D, col: 0xfacc15 },
                { x: ARENA_W / 2 + 0.5, z: 0, w: 1.0, d: ARENA_D, col: 0xfacc15 }
            ];
            borders.forEach(b => {
                const wall = new THREE.Mesh(new THREE.BoxGeometry(b.w, 2.2, b.d), fenceMat);
                wall.position.set(b.x, 1.1, b.z);
                dioramaGroup.add(wall);
                const strip = new THREE.Mesh(
                    new THREE.BoxGeometry(b.w + 0.04, 0.14, b.d + 0.04),
                    new THREE.MeshBasicMaterial({ color: b.col })
                );
                strip.position.set(b.x, 2.15, b.z);
                dioramaGroup.add(strip);
            });

            // 2. 高架モノレール橋＆走るネオン電車（北側奥 Z = -46）
            const railY = 12.5;
            const viaduct = new THREE.Mesh(
                new THREE.BoxGeometry(220, 1.5, 5.2),
                new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
            );
            viaduct.position.set(0, railY, -46);
            dioramaGroup.add(viaduct);

            for (let px = -90; px <= 90; px += 22) {
                const pillar = new THREE.Mesh(
                    new THREE.BoxGeometry(2.2, railY, 3.2),
                    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
                );
                pillar.position.set(px, railY / 2, -46);
                dioramaGroup.add(pillar);
            }

            // 走る4両編成ネオンモノレール
            const trainGroup = new THREE.Group();
            trainGroup.position.set(-80, railY + 1.85, -46);
            const carMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.5 });
            const winMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
            const stripeMat = new THREE.MeshBasicMaterial({ color: 0xff2e7a });
            for (let c = 0; c < 4; c++) {
                const car = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.2, 2.6), carMat);
                car.position.x = c * 8.2;
                const win = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.85, 2.66), winMat);
                win.position.set(c * 8.2, 0.3, 0);
                const st = new THREE.Mesh(new THREE.BoxGeometry(7.64, 0.24, 2.66), stripeMat);
                st.position.set(c * 8.2, -0.55, 0);
                trainGroup.add(car, win, st);
            }
            dioramaGroup.add(trainGroup);
            animatedDiorama.trains.push({ group: trainGroup, speed: 24, minX: -115, maxX: 115 });

            // 3. 湾岸ガントリークレーン（東側＆西側）
            const buildCrane = (cx, cz, rotY) => {
                const cg = new THREE.Group();
                cg.position.set(cx, 0, cz);
                cg.rotation.y = rotY;
                const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5, metalness: 0.4 });
                const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });

                [-5, 5].forEach(lx => {
                    [-3, 3].forEach(lz => {
                        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 24, 1.1), redMat);
                        leg.position.set(lx, 12, lz);
                        cg.add(leg);
                    });
                });
                const boom = new THREE.Mesh(new THREE.BoxGeometry(28, 1.6, 2.2), whiteMat);
                boom.position.set(4, 23, 0);
                cg.add(boom);
                const topA = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8, 7), redMat);
                topA.position.set(0, 27, 0);
                cg.add(topA);

                // 航空障害灯
                const beacon = new THREE.Mesh(
                    new THREE.SphereGeometry(0.45, 8, 8),
                    new THREE.MeshBasicMaterial({ color: 0xff3b30 })
                );
                beacon.position.set(0, 31.4, 0);
                cg.add(beacon);
                animatedDiorama.beaconLights.push(beacon);

                dioramaGroup.add(cg);
            };
            buildCrane(42, -14, Math.PI);
            buildCrane(45, 16, Math.PI);
            buildCrane(-44, -22, 0);

            // 4. 周囲のネオンシティ・ビル群＆巨大電光掲示板
            const bldgConfigs = [
                { x: -52, z: -64, w: 18, h: 42, d: 16, c: 0x0f172a },
                { x: -24, z: -72, w: 22, h: 58, d: 18, c: 0x1e293b },
                { x: 10,  z: -74, w: 20, h: 48, d: 18, c: 0x0f172a },
                { x: 40,  z: -68, w: 24, h: 64, d: 18, c: 0x172033 },
                { x: -58, z: 22,  w: 16, h: 36, d: 22, c: 0x1e293b },
                { x: -48, z: 54,  w: 22, h: 45, d: 18, c: 0x0f172a },
                { x: 0,   z: 66,  w: 28, h: 52, d: 18, c: 0x172033 },
                { x: 46,  z: 58,  w: 20, h: 40, d: 18, c: 0x1e293b }
            ];
            const neonCols = [0x00e5ff, 0xff2e7a, 0xfacc15, 0xa855f7];

            bldgConfigs.forEach((b, idx) => {
                const mesh = new THREE.Mesh(
                    new THREE.BoxGeometry(b.w, b.h, b.d),
                    new THREE.MeshStandardMaterial({ color: b.c, roughness: 0.75 })
                );
                mesh.position.set(b.x, b.h / 2 - 0.3, b.z);
                dioramaGroup.add(mesh);

                // ビル屋上のネオン縁取り
                const rim = new THREE.Mesh(
                    new THREE.BoxGeometry(b.w + 0.4, 0.55, b.d + 0.4),
                    new THREE.MeshBasicMaterial({ color: neonCols[idx % neonCols.length] })
                );
                rim.position.set(b.x, b.h - 0.5, b.z);
                dioramaGroup.add(rim);

                // 窓明かりの帯
                for (let wy = 8; wy < b.h - 5; wy += 6.5) {
                    const winStrip = new THREE.Mesh(
                        new THREE.BoxGeometry(b.w + 0.12, 1.1, b.d + 0.12),
                        new THREE.MeshBasicMaterial({
                            color: (wy + idx) % 2 === 0 ? 0xfef08a : 0x38bdf8,
                            transparent: true,
                            opacity: 0.42
                        })
                    );
                    winStrip.position.set(b.x, wy, b.z);
                    dioramaGroup.add(winStrip);
                }
            });

            // 巨大電光掲示板（北側＆南側）
            const bb1Tex = createBillboardTexture('SAND YARD', 'URBAN BATTLE ARENA // LIVE', '#0284c7', '#be185d');
            const bb1 = new THREE.Mesh(
                new THREE.PlaneGeometry(24, 9),
                new THREE.MeshBasicMaterial({ map: bb1Tex })
            );
            bb1.position.set(-14, 24, -40);
            bb1.rotation.y = 0.22;
            dioramaGroup.add(bb1);

            const bb2Tex = createBillboardTexture('STAY FRESH!', 'LARVITAR // SAND DUEL 3D', '#f59e0b', '#ec4899');
            const bb2 = new THREE.Mesh(
                new THREE.PlaneGeometry(20, 7.5),
                new THREE.MeshBasicMaterial({ map: bb2Tex })
            );
            bb2.position.set(20, 21, -41);
            bb2.rotation.y = -0.25;
            dioramaGroup.add(bb2);

            // 5. 夜空へ伸びるサーチライト（2基）
            [-32, 32].forEach((sx, i) => {
                const beamGeo = new THREE.ConeGeometry(4.8, 55, 16, 1, true);
                beamGeo.translate(0, 27.5, 0);
                const beam = new THREE.Mesh(
                    beamGeo,
                    new THREE.MeshBasicMaterial({
                        color: i === 0 ? 0x00e5ff : 0xff2e7a,
                        transparent: true,
                        opacity: 0.08,
                        side: THREE.DoubleSide,
                        depthWrite: false
                    })
                );
                beam.position.set(sx, 0, -52);
                dioramaGroup.add(beam);
                animatedDiorama.searchlights.push({ mesh: beam, baseRotZ: i === 0 ? -0.25 : 0.25, phase: i * Math.PI });
            });

            scene.add(dioramaGroup);
        }

        // ==================== メイン立体ステージ構築 ====================
        function buildFullStage() {
            // 0. ベースメイン床 (44m x 56m)
            const floorSurf = createPaintableSurface(ARENA_W, ARENA_D, 'mainFloor');
            const floorMesh = new THREE.Mesh(
                new THREE.PlaneGeometry(ARENA_W, ARENA_D),
                new THREE.MeshStandardMaterial({ map: floorSurf.texture, roughness: 0.34, metalness: 0.06 })
            );
            floorMesh.rotation.x = -Math.PI / 2;
            floorMesh.receiveShadow = true;
            floorMesh.userData.paintSurface = floorSurf;
            floorSurf.mesh = floorMesh;
            scene.add(floorMesh);
            scene.userData.mainFloor = floorSurf;

            // =================================================================
            // 1. 両陣地スポーン高台 (Y = 3.2m) ＋ 降下＆登坂スロープ
            // =================================================================
            // シアン陣地（南: +Z側）
            addPaintableBlock(0, 0, 3.2, 22.5, 18.0, 8.0, true);
            addPaintableRamp(-5.5, 15.5, 4.4, 6.0, 0.0, 3.2, '+z'); // +Zへ向かって登るスロープ
            addPaintableRamp(5.5, 15.5, 4.4, 6.0, 0.0, 3.2, '+z');
            // サイド裏取り用低デッキ (Y = 1.6m)
            addPaintableBlock(-13.5, 0, 1.6, 17.5, 8.0, 7.0, true);
            addPaintableBlock(13.5, 0, 1.6, 17.5, 8.0, 7.0, true);

            // マゼンタ陣地（北: -Z側、完全点対称）
            addPaintableBlock(0, 0, 3.2, -22.5, 18.0, 8.0, true);
            addPaintableRamp(-5.5, -15.5, 4.4, 6.0, 0.0, 3.2, '-z'); // -Zへ向かって登るスロープ
            addPaintableRamp(5.5, -15.5, 4.4, 6.0, 0.0, 3.2, '-z');
            addPaintableBlock(-13.5, 0, 1.6, -17.5, 8.0, 7.0, true);
            addPaintableBlock(13.5, 0, 1.6, -17.5, 8.0, 7.0, true);

            // リスポーンパッド装飾
            [
                { z: 23.5, col: 0xf59e0b },
                { z: -23.5, col: 0xe11d48 }
            ].forEach(sp => {
                const pad = new THREE.Mesh(
                    new THREE.CylinderGeometry(2.1, 2.35, 0.16, 28),
                    new THREE.MeshStandardMaterial({ color: sp.col, emissive: sp.col, emissiveIntensity: 0.45 })
                );
                pad.position.set(0, 3.28, sp.z);
                scene.add(pad);
            });

            // =================================================================
            // 2. 中央立体交差＆シンボル・バトルタワー (Y = 1.8m / Y = 3.8m)
            // =================================================================
            // 中央プラットフォーム (Y = 1.8m)
            addPaintableBlock(0, 0, 1.8, 0, 9.6, 9.6, true);
            // 中央へ登る南北スロープ
            addPaintableRamp(0, 7.2, 4.4, 4.8, 0.0, 1.8, '-z');
            addPaintableRamp(0, -7.2, 4.4, 4.8, 0.0, 1.8, '+z');
            // 中央上段のグラフィティ・シンボルブロック (Y = 1.8m → 3.8m)
            addPaintableBlock(0, 1.8, 2.0, 0, 3.4, 3.4, true);

            // =================================================================
            // 3. 東西サイド高台 (Y = 3.6m) ＋ グラフィティコンテナ
            // =================================================================
            // 西側スナイプ高台 (X = -15.5, Y = 3.6m)
            addPaintableBlock(-15.5, 0, 3.6, 0, 7.0, 10.0, true);
            // 東側スナイプ高台 (X = +15.5, Y = 3.6m)
            addPaintableBlock(15.5, 0, 3.6, 0, 7.0, 10.0, true);

            // グラフィティ付き大型貨物コンテナ（戦術的カバー＆視線切り）
            addGraffitiContainer(-8.8, 0, 10.2, 5.6, 2.5, 2.6, 'SAND!', '#0e7490', '#facc15', 'CONTAINER // C-01');
            addGraffitiContainer(8.8, 0, -10.2, 5.6, 2.5, 2.6, 'FRESH!', '#9d174d', '#00e5ff', 'CONTAINER // M-02');
            addGraffitiContainer(9.2, 0, 8.8, 2.6, 2.2, 5.2, 'INK!', '#b45309', '#38bdf8', 'YARD // EAST');
            addGraffitiContainer(-9.2, 0, -8.8, 2.6, 2.2, 5.2, 'DROP!', '#4338ca', '#ff2e7a', 'YARD // WEST');

            // クリアガラス遮蔽物（弾と視線の駆け引き用）
            addGlassShield(-5.2, 1.8, 3.5, 3.2, 1.5, Math.PI / 4);
            addGlassShield(5.2, 1.8, -3.5, 3.2, 1.5, Math.PI / 4);

            // =================================================================
            // 4. 金網ブリッジ（ヒト歩行OK / イカ潜伏ですり抜け落下！）
            // =================================================================
            // 中央タワー(Y=3.8) と 西高台(Y=3.6) / 東高台(Y=3.6) を結ぶ空中金網ブリッジ
            addGrateBridge(-6.8, 3.62, 0, 10.4, 3.2);
            addGrateBridge(6.8, 3.62, 0, 10.4, 3.2);
            // 西・東高台から自陣サイドデッキ(Y=1.6)上空へ張り出す見晴らし金網
            addGrateBridge(-15.5, 3.62, 9.2, 3.4, 8.4);
            addGrateBridge(15.5, 3.62, -9.2, 3.4, 8.4);

            // =================================================================
            // 5. インクで膨らむスポンジギミック（4基：ショートカット開通！）
            // =================================================================
            // 西側高台(Y=3.6)の南側脇：膨らませると高台へ飛び乗れる！
            addSpongeGimmick(-15.5, 0, 7.6, TEAM_CYAN);
            // 東側高台(Y=3.6)の北側脇
            addSpongeGimmick(15.5, 0, -7.6, TEAM_MAGENTA);
            // 中央広場脇の遮蔽＆ジャンプ台スポンジ
            addSpongeGimmick(7.2, 0, 3.6, TEAM_CYAN);
            addSpongeGimmick(-7.2, 0, -3.6, TEAM_MAGENTA);

            // =================================================================
            // 6. 撃つと上昇するプロペラリフト（2基：東西の立体ルート！）
            // =================================================================
            // 東側南ルート：Y=0.3m → Y=3.8m（東高台へ直結！）
            addPropellerLift(15.5, 8.6, 3.6, 3.6, 0.35, 3.8);
            // 西側北ルート：Y=0.3m → Y=3.8m（西高台へ直結！）
            addPropellerLift(-15.5, -8.6, 3.6, 3.6, 0.35, 3.8);

            // =================================================================
            // 7. ストリートプロップ＆頭上トラス・フラッグ飾り
            // =================================================================
            addOverheadTrussArch(14);
            addOverheadTrussArch(-14);
            addFlagGarland(new THREE.Vector3(-21, 9.8, 14), new THREE.Vector3(21, 9.8, -14));
            addFlagGarland(new THREE.Vector3(21, 9.8, 14), new THREE.Vector3(-21, 9.8, -14));

            // 街灯
            addStreetLight(-21.2, 0, 12, 0x00e5ff);
            addStreetLight(21.2, 0, 12, 0x00e5ff);
            addStreetLight(-21.2, 0, -12, 0xff2e7a);
            addStreetLight(21.2, 0, -12, 0xff2e7a);

            // カラーコーン（スロープ入口やコーナーに配置）
            addRoadCone(-8.2, 0, 14.5);
            addRoadCone(8.2, 0, 14.5);
            addRoadCone(-8.2, 0, -14.5);
            addRoadCone(8.2, 0, -14.5);
            addRoadCone(-12.5, 3.6, 4.4);
            addRoadCone(12.5, 3.6, -4.4);
        }



        function getRampHeightAt(ramp, x, z) {
            let t = 0;
            if (ramp.dir === '+z') t = (z - ramp.minZ) / (ramp.maxZ - ramp.minZ);
            else if (ramp.dir === '-z') t = (ramp.maxZ - z) / (ramp.maxZ - ramp.minZ);
            else if (ramp.dir === '+x') t = (x - ramp.minX) / (ramp.maxX - ramp.minX);
            else if (ramp.dir === '-x') t = (ramp.maxX - x) / (ramp.maxX - ramp.minX);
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
            // 金網ブリッジ（地中潜り中はすり抜け落下！）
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
                    if (prevY >= topY - 0.38) floorH = Math.max(floorH, topY);
                }
            }
            return floorH;
        }

        function update(dt, elapsed) {
            // スポンジ伸縮
            for (const sp of sponges) {
                const diff = sp.targetSize - sp.currentSize;
                sp.wobbleVel += diff * 85 * dt;
                sp.wobbleVel *= Math.exp(-8.5 * dt);
                sp.currentSize = Math.max(0.7, sp.currentSize + sp.wobbleVel * dt);
                sp.mesh.scale.setScalar(sp.currentSize);
                sp.mesh.position.set(sp.x, sp.baseY + sp.currentSize / 2, sp.z);
            }
            // プロペラリフト昇降
            for (const lf of propellerLifts) {
                lf.prevY = lf.currentY;
                if (lf.spinSpeed > 0.2) {
                    lf.propHub.rotation.y += lf.spinSpeed * dt;
                    const riseRate = Math.min(5.2, lf.spinSpeed * 0.34);
                    lf.currentY = Math.min(lf.maxY, lf.currentY + riseRate * dt);
                    lf.spinSpeed = Math.max(0, lf.spinSpeed - 5.2 * dt);
                } else {
                    lf.spinSpeed = 0;
                    if (lf.currentY > lf.minY) {
                        lf.currentY = Math.max(lf.minY, lf.currentY - 1.45 * dt);
                        lf.propHub.rotation.y -= 1.8 * dt;
                    }
                }
                lf.liftGroup.position.y = lf.currentY;
            }
            // モノレール＆ジオラマ演出
            for (const tr of animatedDiorama.trains) {
                tr.group.position.x += tr.speed * dt;
                if (tr.group.position.x > tr.maxX) tr.group.position.x = tr.minX;
            }
            for (const sl of animatedDiorama.searchlights) {
                sl.mesh.rotation.z = sl.baseRotZ + Math.sin(elapsed * 0.55 + sl.phase) * 0.32;
                sl.mesh.rotation.x = Math.cos(elapsed * 0.38 + sl.phase) * 0.18;
            }
            const blink = Math.sin(elapsed * 4.5) > 0;
            for (const b of animatedDiorama.beaconLights) b.visible = blink;
            for (const fl of animatedDiorama.windFlags) {
                fl.mesh.rotation.z = Math.sin(elapsed * 3.2 + fl.phase) * 0.18;
            }
        }

        function resetGimmicks() {
            sponges.forEach((sp, i) => {
                sp.team = i % 2 === 0 ? TEAM_CYAN : TEAM_MAGENTA;
                sp.level = 1;
                sp.targetSize = 1.45;
                const cfg = TEAM_CONFIG[sp.team];
                sp.mat.color.setHex(cfg.colorInt);
                sp.mat.emissive.setHex(cfg.emissiveInt || 0x332200);
            });
            propellerLifts.forEach(lf => {
                lf.spinSpeed = 0;
                lf.currentY = lf.minY;
                lf.liftGroup.position.y = lf.minY;
            });
        }

        buildFullStage();
        buildBackgroundDiorama();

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
            sampleFloorHeight,
            hitSponge,
            hitPropellerLift,
            update,
            resetGimmicks
        };
    }

    global.SandFieldStage = { create, ARENA_W, ARENA_D };
})(window);
