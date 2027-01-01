/**
 * js/larvitar.js
 * NO.0246 ヨーギラス 高精細SDFスカルプト＆地中潜り3Dモデルモジュール
 * （ジオメトリを初回1回だけ生成してキャッシュし、自機・相手・BOTで共有して高速化）
 */
(function (global) {
    'use strict';

    let cachedGeos = null;

        function clamp(x, a, b) {
            return x < a ? a : (x > b ? b : x);
        }

        function smin(a, b, k) {
            const h = Math.max(k - Math.abs(a - b), 0.0) / k;
            return Math.min(a, b) - h * h * k * 0.25;
        }

        function smax(a, b, k) {
            const h = Math.max(k - Math.abs(a - b), 0.0) / k;
            return Math.max(a, b) + h * h * k * 0.25;
        }

        function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
            const x = px - cx;
            const y = py - cy;
            const z = pz - cz;
            const k0x = x / rx, k0y = y / ry, k0z = z / rz;
            const k0 = Math.sqrt(k0x * k0x + k0y * k0y + k0z * k0z);
            if (k0 < 1e-6) return -Math.min(rx, Math.min(ry, rz));
            const k1x = x / (rx * rx), k1y = y / (ry * ry), k1z = z / (rz * rz);
            const k1 = Math.sqrt(k1x * k1x + k1y * k1y + k1z * k1z);
            return k0 * (k0 - 1.0) / k1;
        }

        function sdRoundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
            const bax = bx - ax, bay = by - ay, baz = bz - az;
            const l2 = bax * bax + bay * bay + baz * baz;
            const rr = r1 - r2;
            const a2 = l2 - rr * rr;
            const il2 = 1.0 / l2;

            const pax = px - ax, pay = py - ay, paz = pz - az;
            const y = pax * bax + pay * bay + paz * baz;
            const z = y - l2;
            const cx = pax * l2 - bax * y;
            const cy = pay * l2 - bay * y;
            const cz = paz * l2 - baz * y;
            const x2 = cx * cx + cy * cy + cz * cz;
            const y2 = y * y * l2;
            const z2 = z * z * l2;

            const k = Math.sign(rr) * rr * rr * x2;
            if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
            if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
            return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
        }

        // お腹の赤い3段甲殻（カイト/ひし形シールド）の2D距離（SDF浮き出しと3Dデカールで共有）
        function bellyShieldDist2D(x, y) {
            // 上端 y=0.71, 左右角(±0.205, y=0.41), 下端 y=0.15
            if (y > 0.77 || y < 0.09) return 0.2;
            let hw = 0.0;
            if (y >= 0.41) {
                const t = clamp((y - 0.41) / 0.30, 0.0, 1.2);
                hw = 0.205 * (1.0 - Math.pow(t, 1.12));
            } else {
                const t = clamp((0.41 - y) / 0.26, 0.0, 1.2);
                hw = 0.205 * (1.0 - 0.85 * Math.pow(t, 1.45));
            }
            const dx = Math.abs(x) - Math.max(0.0, hw);
            const dy = Math.max(y - 0.71, 0.15 - y);
            return Math.max(dx, dy);
        }

        // ============================================================================
        // 2. ヨーギラス本体の純粋スカラSDF (`bodySDF`) — オブジェクト生成ゼロ
        // ============================================================================
        function bodySDF(x, y, z) {
            const ax = x < 0.0 ? -x : x;

            // 1. 洋梨型の恐竜胴体（下腹部〜胸部〜後頭部へ滑らかに繋がる背骨ライン）
            const dBelly = sdEllipsoid(x, y, z, 0.0, 0.47, -0.02, 0.44, 0.40, 0.43);
            const dChest = sdEllipsoid(x, y, z, 0.0, 0.75,  0.00, 0.355, 0.32, 0.345);
            const dSpine = sdRoundCone(x, y, z, 0.0, 0.46, -0.04, 0.0, 1.07, 0.00, 0.415, 0.345);

            // 2. 頭蓋ドーム ＆ 前方に張り出した丸い口元（マズル）
            const dHead   = sdEllipsoid(x, y, z, 0.0, 1.06, 0.03, 0.375, 0.385, 0.395);
            const dMuzzle = sdEllipsoid(x, y, z, 0.0, 0.94, 0.23, 0.290, 0.225, 0.290);

            let d = smin(dBelly, dChest, 0.13);
            d = smin(d, dSpine, 0.11);
            d = smin(d, dHead, 0.105);
            d = smin(d, dMuzzle, 0.105);

            // 顎下・首元の明確なくびれオーバーハング（赤いお腹甲殻の上端すぐ上）
            const dJawTuck = sdEllipsoid(x, y, z, 0.0, 0.735, 0.425, 0.26, 0.082, 0.145);
            d = smax(d, -dJawTuck, 0.072);

            // 股下を床(y=0)から浮かせる
            d = smax(d, -(y - 0.125), 0.05);

            // 3. 頭頂の扁平ブレード状ツノ: (0, 1.30, 0.03) -> (0, 2.05, -0.22)
            // 正面からはシャープで細身、横からは幅広で先端が丸いブレード断面
            {
                const vx = 0.0, vy = 0.75, vz = -0.25; // (2.05-1.30, -0.22-0.03)
                const vLen2 = vy * vy + vz * vz;
                const tH = clamp(((y - 1.30) * vy + (z - 0.03) * vz) / vLen2, 0.0, 1.0);
                const cy = 1.30 + vy * tH;
                const cz = 0.03 + vz * tH;
                const rx = 0.095 + (0.036 - 0.095) * tH; // 左右厚み（細い）
                const rz = 0.172 + (0.062 - 0.172) * tH; // 前後幅（広いブレード）
                const dxN = x / rx;
                const dyN = (y - cy) / rz;
                const dzN = (z - cz) / rz;
                const dHorn = (Math.sqrt(dxN * dxN + dyN * dyN + dzN * dzN) - 1.0) * rx;
                d = smin(d, dHorn, 0.075);
            }

            // 4. 短いヒレ状の円錐腕: 肩(±0.35, 0.72, 0.08) -> 先端(±0.61, 0.53, 0.25)
            const dArm = sdRoundCone(
                ax, y, z * 0.95,
                0.34, 0.73, 0.08 * 0.95,
                0.61, 0.53, 0.25 * 0.95,
                0.118, 0.035
            );
            d = smin(d, dArm, 0.055);

            // 5. 恐竜らしい丸い太もも (±0.32, 0.34, -0.02) と前外向きの足 (y=0 でフラット接地)
            const dThigh = sdEllipsoid(ax, y, z, 0.325, 0.34, -0.02, 0.198, 0.245, 0.22);
            let dFoot = sdRoundCone(
                ax, y * 1.30, z,
                0.32, 0.082 * 1.30, -0.02,
                0.385, 0.038 * 1.30, 0.225,
                0.128, 0.080
            ) / 1.15;
            dFoot = smax(dFoot, -y, 0.012);
            d = smin(d, smin(dThigh, dFoot, 0.06), 0.06);

            // 6. お尻後方の尻尾センター円錐コア: (0, 0.42, -0.36) -> (0, 0.46, -0.76)
            const dTailCore = sdRoundCone(x, y, z, 0.0, 0.42, -0.36, 0.0, 0.46, -0.76, 0.165, 0.044);
            d = smin(d, dTailCore, 0.058);

            // 7. 立体スカルプトレリーフ（お腹甲殻のわずかな浮き出し +0.009 ＆ 4つの黒ひし形の浅い彫り込み -0.006）
            if (z > 0.18 && y > 0.11 && y < 0.76 && ax < 0.25) {
                const ds = bellyShieldDist2D(x, y);
                if (ds < 0.022) {
                    d -= 0.0085 * clamp((0.014 - ds) / 0.028, 0.0, 1.0);
                }
            }

            // 左右脇腹の黒ひし形レリーフ窪み
            if (y > 0.32 && y < 0.65 && z > -0.05 && z < 0.32 && ax > 0.26) {
                const u = (z - 0.13) * 0.92 - (ax - 0.40) * 0.32;
                const v = y - 0.48;
                const ru = Math.abs(u * 0.96 - v * 0.26);
                const rv = Math.abs(u * 0.26 + v * 0.96);
                const dd = (ru / 0.082 + rv / 0.108 - 1.0) * 0.065;
                if (dd < 0.014) {
                    d += 0.0055 * clamp((0.012 - dd) / 0.024, 0.0, 1.0);
                }
            }

            // 背中上部左右の黒ひし形レリーフ窪み
            if (y > 0.52 && y < 0.85 && z < -0.18 && ax < 0.35) {
                const u = ax - 0.20;
                const v = y - 0.68;
                const ru = Math.abs(u * 0.94 + v * 0.34);
                const rv = Math.abs(-u * 0.34 + v * 0.94);
                const dd = (ru / 0.072 + rv / 0.095 - 1.0) * 0.058;
                if (dd < 0.014) {
                    d += 0.0055 * clamp((0.012 - dd) / 0.024, 0.0, 1.0);
                }
            }

            return d;
        }

        // 解析的SDF勾配（法線ベクトル計算）
        function bodyGrad(x, y, z, out) {
            const e = 0.002;
            const dx = bodySDF(x + e, y, z) - bodySDF(x - e, y, z);
            const dy = bodySDF(x, y + e, z) - bodySDF(x, y - e, z);
            const dz = bodySDF(x, y, z + e) - bodySDF(x, y, z - e);
            const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1.0;
            out[0] = dx / len;
            out[1] = dy / len;
            out[2] = dz / len;
        }

        // ============================================================================
        // 3. 高速 Naive Surface Nets (h = 0.027) + 6回接線スムージング + 3回ニュートン法投影
        // ============================================================================
        const SN_EDGES = [
            [0, 1], [2, 3], [4, 5], [6, 7],
            [0, 2], [1, 3], [4, 6], [5, 7],
            [0, 4], [1, 5], [2, 6], [3, 7]
        ];

        function buildBodySurfaceNets() {
            const minX = -0.88, maxX = 0.88;
            const minY = -0.06, maxY = 2.22;
            const minZ = -0.95, maxZ = 0.85;
            const pitch = 0.027;

            const nx = Math.round((maxX - minX) / pitch) + 1;
            const ny = Math.round((maxY - minY) / pitch) + 1;
            const nz = Math.round((maxZ - minZ) / pitch) + 1;

            const stepX = (maxX - minX) / (nx - 1);
            const stepY = (maxY - minY) / (ny - 1);
            const stepZ = (maxZ - minZ) / (nz - 1);

            const strideY = nx;
            const strideZ = nx * ny;
            const totalGrid = nx * ny * nz;

            const field = new Float32Array(totalGrid);
            field.fill(10.0);

            // 4x4x4 粗ブロック枝刈りで高速評価（モバイルでも約20ms）
            const B = 4;
            const skipThresh = Math.hypot(B * stepX, B * stepY, B * stepZ) * 2.6;
            const bxCount = Math.ceil(nx / B);
            const byCount = Math.ceil(ny / B);
            const bzCount = Math.ceil(nz / B);

            for (let bz = 0; bz < bzCount; bz++) {
                const z0 = bz * B, z1 = Math.min(z0 + B, nz);
                const cz = minZ + ((z0 + z1 - 1) * 0.5) * stepZ;

                for (let by = 0; by < byCount; by++) {
                    const y0 = by * B, y1 = Math.min(y0 + B, ny);
                    const cy = minY + ((y0 + y1 - 1) * 0.5) * stepY;

                    for (let bx = 0; bx < bxCount; bx++) {
                        const x0 = bx * B, x1 = Math.min(x0 + B, nx);
                        const cx = minX + ((x0 + x1 - 1) * 0.5) * stepX;

                        const dc = bodySDF(cx, cy, cz);
                        if (Math.abs(dc) < skipThresh) {
                            for (let iz = z0; iz < z1; iz++) {
                                const pz = minZ + iz * stepZ;
                                const zOff = iz * strideZ;
                                for (let iy = y0; iy < y1; iy++) {
                                    const py = minY + iy * stepY;
                                    const yzOff = zOff + iy * strideY;
                                    for (let ix = x0; ix < x1; ix++) {
                                        field[yzOff + ix] = bodySDF(minX + ix * stepX, py, pz);
                                    }
                                }
                            }
                        } else {
                            const fillVal = dc > 0.0 ? 10.0 : -10.0;
                            for (let iz = z0; iz < z1; iz++) {
                                const zOff = iz * strideZ;
                                for (let iy = y0; iy < y1; iy++) {
                                    const yzOff = zOff + iy * strideY;
                                    for (let ix = x0; ix < x1; ix++) {
                                        field[yzOff + ix] = fillVal;
                                    }
                                }
                            }
                        }
                    }
                }
            }

            

            const cellVertIdx = new Int32Array(totalGrid);
            cellVertIdx.fill(-1);

            const verts = [];
            const cVals = new Float32Array(8);
            const cPos = [
                [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
                [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]
            ];

            for (let iz = 0; iz < nz - 1; iz++) {
                const zOff0 = iz * strideZ;
                const zOff1 = (iz + 1) * strideZ;
                const pz0 = minZ + iz * stepZ;

                for (let iy = 0; iy < ny - 1; iy++) {
                    const y00 = zOff0 + iy * strideY;
                    const y10 = zOff0 + (iy + 1) * strideY;
                    const y01 = zOff1 + iy * strideY;
                    const y11 = zOff1 + (iy + 1) * strideY;
                    const py0 = minY + iy * stepY;

                    for (let ix = 0; ix < nx - 1; ix++) {
                        const v0 = field[y00 + ix];
                        const v1 = field[y00 + ix + 1];
                        const v2 = field[y10 + ix];
                        const v3 = field[y10 + ix + 1];
                        const v4 = field[y01 + ix];
                        const v5 = field[y01 + ix + 1];
                        const v6 = field[y11 + ix];
                        const v7 = field[y11 + ix + 1];

                        let mask = 0;
                        if (v0 < 0) mask |= 1;
                        if (v1 < 0) mask |= 2;
                        if (v2 < 0) mask |= 4;
                        if (v3 < 0) mask |= 8;
                        if (v4 < 0) mask |= 16;
                        if (v5 < 0) mask |= 32;
                        if (v6 < 0) mask |= 64;
                        if (v7 < 0) mask |= 128;

                        if (mask === 0 || mask === 255) continue;

                        cVals[0] = v0; cVals[1] = v1; cVals[2] = v2; cVals[3] = v3;
                        cVals[4] = v4; cVals[5] = v5; cVals[6] = v6; cVals[7] = v7;

                        let sx = 0, sy = 0, sz = 0, cnt = 0;
                        const px0 = minX + ix * stepX;

                        for (let e = 0; e < 12; e++) {
                            const cA = SN_EDGES[e][0];
                            const cB = SN_EDGES[e][1];
                            const dA = cVals[cA];
                            const dB = cVals[cB];
                            if ((dA < 0) !== (dB < 0)) {
                                const t = dA / (dA - dB);
                                const pA = cPos[cA];
                                const pB = cPos[cB];
                                sx += px0 + (pA[0] + (pB[0] - pA[0]) * t) * stepX;
                                sy += py0 + (pA[1] + (pB[1] - pA[1]) * t) * stepY;
                                sz += pz0 + (pA[2] + (pB[2] - pA[2]) * t) * stepZ;
                                cnt++;
                            }
                        }

                        cellVertIdx[y00 + ix] = verts.length / 3;
                        verts.push(sx / cnt, sy / cnt, sz / cnt);
                    }
                }
            }

            const vertCount = verts.length / 3;
            const quads = [];
            // 高速フラット隣接リスト（各頂点最大12隣接）
            const maxDeg = 12;
            const adj = new Int32Array(vertCount * maxDeg);
            const deg = new Uint8Array(vertCount);

            function linkVerts(a, b) {
                const da = deg[a];
                let exists = false;
                for (let k = 0; k < da; k++) {
                    if (adj[a * maxDeg + k] === b) { exists = true; break; }
                }
                if (!exists && da < maxDeg) {
                    adj[a * maxDeg + da] = b;
                    deg[a] = da + 1;
                }
                const db = deg[b];
                exists = false;
                for (let k = 0; k < db; k++) {
                    if (adj[b * maxDeg + k] === a) { exists = true; break; }
                }
                if (!exists && db < maxDeg) {
                    adj[b * maxDeg + db] = a;
                    deg[b] = db + 1;
                }
            }

            for (let iz = 1; iz < nz - 1; iz++) {
                const zOff = iz * strideZ;
                for (let iy = 1; iy < ny - 1; iy++) {
                    const yzOff = zOff + iy * strideY;
                    for (let ix = 1; ix < nx - 1; ix++) {
                        const idx = yzOff + ix;
                        const d0 = field[idx];

                        if ((d0 < 0) !== (field[idx + 1] < 0)) {
                            const c0 = cellVertIdx[idx - strideY - strideZ];
                            const c1 = cellVertIdx[idx - strideZ];
                            const c2 = cellVertIdx[idx];
                            const c3 = cellVertIdx[idx - strideY];
                            if (c0 >= 0 && c1 >= 0 && c2 >= 0 && c3 >= 0) {
                                quads.push(c0, c1, c2, c3);
                                linkVerts(c0, c1); linkVerts(c1, c2); linkVerts(c2, c3); linkVerts(c3, c0);
                            }
                        }

                        if ((d0 < 0) !== (field[idx + strideY] < 0)) {
                            const c0 = cellVertIdx[idx - 1 - strideZ];
                            const c1 = cellVertIdx[idx - 1];
                            const c2 = cellVertIdx[idx];
                            const c3 = cellVertIdx[idx - strideZ];
                            if (c0 >= 0 && c1 >= 0 && c2 >= 0 && c3 >= 0) {
                                quads.push(c0, c1, c2, c3);
                                linkVerts(c0, c1); linkVerts(c1, c2); linkVerts(c2, c3); linkVerts(c3, c0);
                            }
                        }

                        if ((d0 < 0) !== (field[idx + strideZ] < 0)) {
                            const c0 = cellVertIdx[idx - 1 - strideY];
                            const c1 = cellVertIdx[idx - strideY];
                            const c2 = cellVertIdx[idx];
                            const c3 = cellVertIdx[idx - 1];
                            if (c0 >= 0 && c1 >= 0 && c2 >= 0 && c3 >= 0) {
                                quads.push(c0, c1, c2, c3);
                                linkVerts(c0, c1); linkVerts(c1, c2); linkVerts(c2, c3); linkVerts(c3, c0);
                            }
                        }
                    }
                }
            }

            // 6回の接線方向ラプラシアンスムージング ＋ 3回の解析的ニュートン法投影
            const pos = new Float32Array(verts);
            const tmp = new Float32Array(pos.length);
            const g = [0, 0, 0];

            for (let pass = 0; pass < 6; pass++) {
                for (let i = 0; i < vertCount; i++) {
                    const cnt = deg[i];
                    const i3 = i * 3;
                    const px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
                    if (cnt === 0) {
                        tmp[i3] = px; tmp[i3 + 1] = py; tmp[i3 + 2] = pz;
                        continue;
                    }
                    let ax = 0, ay = 0, az = 0;
                    const base = i * maxDeg;
                    for (let k = 0; k < cnt; k++) {
                        const n3 = adj[base + k] * 3;
                        ax += pos[n3]; ay += pos[n3 + 1]; az += pos[n3 + 2];
                    }
                    const inv = 1.0 / cnt;
                    const dx = ax * inv - px;
                    const dy = ay * inv - py;
                    const dz = az * inv - pz;

                    bodyGrad(px, py, pz, g);
                    const dotN = dx * g[0] + dy * g[1] + dz * g[2];
                    tmp[i3]     = px + (dx - dotN * g[0]) * 0.52;
                    tmp[i3 + 1] = py + (dy - dotN * g[1]) * 0.52;
                    tmp[i3 + 2] = pz + (dz - dotN * g[2]) * 0.52;
                }
                pos.set(tmp);

                if (pass === 2) {
                    for (let i = 0; i < vertCount; i++) {
                        const i3 = i * 3;
                        const px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
                        const d = clamp(bodySDF(px, py, pz), -stepX * 0.85, stepX * 0.85);
                        bodyGrad(px, py, pz, g);
                        pos[i3]     = px - d * g[0];
                        pos[i3 + 1] = py - d * g[1];
                        pos[i3 + 2] = pz - d * g[2];
                    }
                }
            }

            // 仕上げ3回の厳密な bodySDF = 0 ニュートン法投影
            for (let proj = 0; proj < 3; proj++) {
                for (let i = 0; i < vertCount; i++) {
                    const i3 = i * 3;
                    const px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
                    const d = clamp(bodySDF(px, py, pz), -stepX * 0.85, stepX * 0.85);
                    bodyGrad(px, py, pz, g);
                    pos[i3]     = px - d * g[0];
                    pos[i3 + 1] = py - d * g[1];
                    pos[i3 + 2] = pz - d * g[2];
                }
            }

            // 解析的頂点法線
            const normals = new Float32Array(pos.length);
            for (let i = 0; i < vertCount; i++) {
                const i3 = i * 3;
                bodyGrad(pos[i3], pos[i3 + 1], pos[i3 + 2], g);
                normals[i3]     = g[0];
                normals[i3 + 1] = g[1];
                normals[i3 + 2] = g[2];
            }

            // 表向きクアッド三角形分割
            const numQuads = quads.length / 4;
            const indices = new Uint32Array(numQuads * 6);
            let ptr = 0;

            for (let q = 0; q < numQuads; q++) {
                const q4 = q * 4;
                const i0 = quads[q4], i1 = quads[q4 + 1], i2 = quads[q4 + 2], i3 = quads[q4 + 3];
                const p0x = pos[i0 * 3], p0y = pos[i0 * 3 + 1], p0z = pos[i0 * 3 + 2];
                const e1x = pos[i1 * 3] - p0x, e1y = pos[i1 * 3 + 1] - p0y, e1z = pos[i1 * 3 + 2] - p0z;
                const e2x = pos[i2 * 3] - p0x, e2y = pos[i2 * 3 + 1] - p0y, e2z = pos[i2 * 3 + 2] - p0z;

                const cx = e1y * e2z - e1z * e2y;
                const cy = e1z * e2x - e1x * e2z;
                const cz = e1x * e2y - e1y * e2x;

                const nxAvg = normals[i0 * 3] + normals[i1 * 3] + normals[i2 * 3] + normals[i3 * 3];
                const nyAvg = normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1] + normals[i3 * 3 + 1];
                const nzAvg = normals[i0 * 3 + 2] + normals[i1 * 3 + 2] + normals[i2 * 3 + 2] + normals[i3 * 3 + 2];

                if (cx * nxAvg + cy * nyAvg + cz * nzAvg >= 0) {
                    indices[ptr++] = i0; indices[ptr++] = i1; indices[ptr++] = i2;
                    indices[ptr++] = i0; indices[ptr++] = i2; indices[ptr++] = i3;
                } else {
                    indices[ptr++] = i0; indices[ptr++] = i2; indices[ptr++] = i1;
                    indices[ptr++] = i0; indices[ptr++] = i3; indices[ptr++] = i2;
                }
            }

            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
            geo.setIndex(new THREE.BufferAttribute(indices, 1));
            geo.computeBoundingSphere();
            return geo;
        }

        // ============================================================================
        // 4. 【フリーズゼロ保証】完全有界ループによる解析的SDF曲面投影エンジン（Raycaster一切不使用）
        // ============================================================================

        function signedArea2D(poly) {
            let area = 0.0;
            const n = poly.length;
            for (let i = 0; i < n; i++) {
                const a = poly[i];
                const b = poly[(i + 1) % n];
                area += a[0] * b[1] - b[0] * a[1];
            }
            return area * 0.5;
        }

        /**
         * 2Dポリゴンの頂点重複・共線スパイク除去とCCW正規化（すべて固定回数の for ループ）
         */
        function cleanPoly2D(rawPoly) {
            if (!rawPoly || rawPoly.length < 3) return [];
            const dedup = [];
            for (let i = 0; i < rawPoly.length; i++) {
                const p = rawPoly[i];
                if (dedup.length === 0) {
                    dedup.push([p[0], p[1]]);
                } else {
                    const prev = dedup[dedup.length - 1];
                    if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-4) {
                        dedup.push([p[0], p[1]]);
                    }
                }
            }
            if (dedup.length > 1) {
                const first = dedup[0];
                const last = dedup[dedup.length - 1];
                if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-4) {
                    dedup.pop();
                }
            }
            if (dedup.length < 3) return [];

            // 共線・折り返しスパイク除去
            const filtered = [];
            const m = dedup.length;
            for (let i = 0; i < m; i++) {
                const prev = dedup[(i - 1 + m) % m];
                const curr = dedup[i];
                const next = dedup[(i + 1) % m];
                const ux = curr[0] - prev[0], uy = curr[1] - prev[1];
                const vx = next[0] - curr[0], vy = next[1] - curr[1];
                const lenU = Math.hypot(ux, uy);
                const lenV = Math.hypot(vx, vy);
                if (lenU > 1e-4 && lenV > 1e-4) {
                    const sinAngle = Math.abs(ux * vy - uy * vx) / (lenU * lenV);
                    const dotUV = (ux * vx + uy * vy) / (lenU * lenV);
                    // 180度折り返し針スパイクのみ除外
                    if (!(sinAngle < 1e-3 && dotUV < -0.5)) {
                        filtered.push(curr);
                    }
                }
            }

            if (filtered.length < 3) return [];
            const area = signedArea2D(filtered);
            if (Math.abs(area) < 1e-6) return [];
            if (area < 0) filtered.reverse();
            return filtered;
        }

        /**
         * 完全有界 for ループによる 2D Sutherland-Hodgman ポリゴンクリッピング
         */
        function clipPolygon2D(subjectRaw, clipRaw) {
            const clip = cleanPoly2D(clipRaw);
            let output = cleanPoly2D(subjectRaw);
            if (clip.length < 3 || output.length < 3) return [];

            const clipLen = clip.length;
            for (let i = 0; i < clipLen; i++) {
                const a = clip[i];
                const b = clip[(i + 1) % clipLen];
                const abx = b[0] - a[0];
                const aby = b[1] - a[1];

                const input = output;
                output = [];
                const inLen = input.length;
                if (inLen === 0) break;

                let S = input[inLen - 1];
                let sIn = (abx * (S[1] - a[1]) - aby * (S[0] - a[0])) >= -1e-8;

                for (let j = 0; j < inLen; j++) {
                    const E = input[j];
                    const eIn = (abx * (E[1] - a[1]) - aby * (E[0] - a[0])) >= -1e-8;

                    if (eIn !== sIn) {
                        const dx1 = E[0] - S[0], dy1 = E[1] - S[1];
                        const denom = dx1 * aby - dy1 * abx;
                        let pt;
                        if (Math.abs(denom) < 1e-10) {
                            pt = [(S[0] + E[0]) * 0.5, (S[1] + E[1]) * 0.5];
                        } else {
                            const t = clamp(((a[0] - S[0]) * aby - (a[1] - S[1]) * abx) / denom, 0.0, 1.0);
                            pt = [S[0] + t * dx1, S[1] + t * dy1];
                        }
                        output.push(pt);
                    }
                    if (eIn) {
                        output.push(E);
                    }
                    S = E;
                    sIn = eIn;
                }
            }
            return cleanPoly2D(output);
        }

        /**
         * 接平面ローカル基底 (O, U, V, W) を生成
         * O = interiorCenter + 0.75 * N, W = -N (内側向き), U = normalize(up × N), V = normalize(N × U)
         */
        function createTangentFrame(interiorCenter, outwardNormalDir) {
            const N = outwardNormalDir.clone().normalize();
            const up = Math.abs(N.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
            const U = new THREE.Vector3().crossVectors(up, N).normalize();
            const V = new THREE.Vector3().crossVectors(N, U).normalize();
            const O = interiorCenter.clone().addScaledVector(N, 0.75);
            const W = N.clone().negate();
            return { O, U, V, W, N };
        }

        /**
         * THREE.ShapeUtils.triangulateShape + 4パス固定の最長辺二等分 + 24ステップ解析的スフィアトレーシング + 4ステップニュートン投影
         * Raycasterゼロ・whileループゼロで ~1ms で立体曲面に100%密着した 3D BufferGeometry を生成！
         */
        function projectPolygonsAnalytical(polygons2D, frame, layerOffset = 0.0045, maxEdge = 0.019) {
            let tris = [];

            for (let pIdx = 0; pIdx < polygons2D.length; pIdx++) {
                const clean = cleanPoly2D(polygons2D[pIdx]);
                if (clean.length < 3) continue;

                const contourVec2 = [];
                for (let i = 0; i < clean.length; i++) {
                    contourVec2.push(new THREE.Vector2(clean[i][0], clean[i][1]));
                }

                const faceIndices = THREE.ShapeUtils.triangulateShape(contourVec2, []);
                for (let f = 0; f < faceIndices.length; f++) {
                    const tri = faceIndices[f];
                    tris.push([
                        clean[tri[0]],
                        clean[tri[1]],
                        clean[tri[2]]
                    ]);
                }
            }

            // 厳密に4パス固定（有界 for ループ）の最長辺二等分サブディビジョン（頭やお腹の曲率に滑らかにフィット）
            for (let pass = 0; pass < 5; pass++) {
                const nextTris = [];
                let splitCount = 0;
                for (let i = 0; i < tris.length; i++) {
                    const t = tris[i];
                    const a = t[0], b = t[1], c = t[2];
                    const dab = Math.hypot(b[0] - a[0], b[1] - a[1]);
                    const dbc = Math.hypot(c[0] - b[0], c[1] - b[1]);
                    const dca = Math.hypot(a[0] - c[0], a[1] - c[1]);
                    const maxD = Math.max(dab, Math.max(dbc, dca));

                    if (maxD <= maxEdge) {
                        nextTris.push(t);
                    } else {
                        splitCount++;
                        if (dab >= dbc && dab >= dca) {
                            const m = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
                            nextTris.push([a, m, c], [m, b, c]);
                        } else if (dbc >= dab && dbc >= dca) {
                            const m = [(b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5];
                            nextTris.push([b, m, a], [m, c, a]);
                        } else {
                            const m = [(c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5];
                            nextTris.push([c, m, b], [m, a, b]);
                        }
                    }
                }
                tris = nextTris;
                if (splitCount === 0) break;
            }

            // 共有2D頂点マージ
            const vertMap = new Map();
            const uniqueUV = [];
            const indices = [];

            for (let i = 0; i < tris.length; i++) {
                const t = tris[i];
                const triIdx = [0, 0, 0];
                for (let k = 0; k < 3; k++) {
                    const pt = t[k];
                    const key = Math.round(pt[0] * 100000) + '_' + Math.round(pt[1] * 100000);
                    let idx = vertMap.get(key);
                    if (idx === undefined) {
                        idx = uniqueUV.length;
                        uniqueUV.push(pt);
                        vertMap.set(key, idx);
                    }
                    triIdx[k] = idx;
                }
                if (triIdx[0] !== triIdx[1] && triIdx[1] !== triIdx[2] && triIdx[2] !== triIdx[0]) {
                    indices.push(triIdx[0], triIdx[1], triIdx[2]);
                }
            }

            const vCount = uniqueUV.length;
            const positions = new Float32Array(vCount * 3);
            const normals   = new Float32Array(vCount * 3);

            const ox = frame.O.x, oy = frame.O.y, oz = frame.O.z;
            const ux = frame.U.x, uy = frame.U.y, uz = frame.U.z;
            const vx = frame.V.x, vy = frame.V.y, vz = frame.V.z;
            const wx = frame.W.x, wy = frame.W.y, wz = frame.W.z;
            const g = [0, 0, 0];

            // 各頂点を O + u*U + v*V から W 方向に24回スフィアトレーシング ＋ 4回ニュートン法で bodySDF = 0 へ厳密吸着
            for (let i = 0; i < vCount; i++) {
                const u = uniqueUV[i][0];
                const v = uniqueUV[i][1];

                let px = ox + u * ux + v * vx;
                let py = oy + u * uy + v * vy;
                let pz = oz + u * uz + v * vz;

                for (let step = 0; step < 24; step++) {
                    const d = bodySDF(px, py, pz);
                    if (Math.abs(d) < 0.0005) break;
                    px += wx * d * 0.85;
                    py += wy * d * 0.85;
                    pz += wz * d * 0.85;
                }

                for (let nStep = 0; nStep < 4; nStep++) {
                    const d = bodySDF(px, py, pz);
                    bodyGrad(px, py, pz, g);
                    px -= d * g[0];
                    py -= d * g[1];
                    pz -= d * g[2];
                }

                bodyGrad(px, py, pz, g);
                const i3 = i * 3;
                positions[i3]     = px + g[0] * layerOffset;
                positions[i3 + 1] = py + g[1] * layerOffset;
                positions[i3 + 2] = pz + g[2] * layerOffset;

                normals[i3]     = g[0];
                normals[i3 + 1] = g[1];
                normals[i3 + 2] = g[2];
            }

            // 表向きワインディング検証（裏面カリング防止）
            for (let t = 0; t < indices.length; t += 3) {
                const i0 = indices[t], i1 = indices[t + 1], i2 = indices[t + 2];
                const p0x = positions[i0 * 3], p0y = positions[i0 * 3 + 1], p0z = positions[i0 * 3 + 2];
                const e1x = positions[i1 * 3] - p0x, e1y = positions[i1 * 3 + 1] - p0y, e1z = positions[i1 * 3 + 2] - p0z;
                const e2x = positions[i2 * 3] - p0x, e2y = positions[i2 * 3 + 1] - p0y, e2z = positions[i2 * 3 + 2] - p0z;

                const cx = e1y * e2z - e1z * e2y;
                const cy = e1z * e2x - e1x * e2z;
                const cz = e1x * e2y - e1y * e2x;

                const nxAvg = normals[i0 * 3] + normals[i1 * 3] + normals[i2 * 3];
                const nyAvg = normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1];
                const nzAvg = normals[i0 * 3 + 2] + normals[i1 * 3 + 2] + normals[i2 * 3 + 2];

                if (cx * nxAvg + cy * nyAvg + cz * nzAvg < 0) {
                    indices[t + 1] = i2;
                    indices[t + 2] = i1;
                }
            }

            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
            geo.setIndex(indices);
            geo.computeBoundingSphere();
            return geo;
        }

        /**
         * X = 0 鏡像反転ジオメトリ生成（左右完全対称・法線とワインディングも正維持）
         */
        function mirrorGeometryX(srcGeo) {
            const dst = srcGeo.clone();
            const pos = dst.attributes.position.array;
            const nrm = dst.attributes.normal.array;
            for (let i = 0; i < pos.length; i += 3) {
                pos[i] = -pos[i];
                nrm[i] = -nrm[i];
            }
            if (dst.index) {
                const idx = dst.index.array;
                for (let i = 0; i < idx.length; i += 3) {
                    const tmp = idx[i + 1];
                    idx[i + 1] = idx[i + 2];
                    idx[i + 2] = tmp;
                }
            }
            dst.computeBoundingSphere();
            return dst;
        }

        function makeEllipse2D(cu, cv, ru, rv, segs = 32, tilt = 0.0) {
            const pts = [];
            const c = Math.cos(tilt), s = Math.sin(tilt);
            for (let i = 0; i < segs; i++) {
                const a = (i / segs) * Math.PI * 2.0;
                const u = Math.cos(a) * ru;
                const v = Math.sin(a) * rv;
                pts.push([cu + u * c - v * s, cv + u * s + v * c]);
            }
            return pts;
        }

        function makeRibbon2D(pts, halfW, taper = true) {
            const left = [];
            const right = [];
            const n = pts.length;
            for (let i = 0; i < n; i++) {
                const p0 = pts[Math.max(0, i - 1)];
                const p1 = pts[Math.min(n - 1, i + 1)];
                let tx = p1[0] - p0[0];
                let ty = p1[1] - p0[1];
                const len = Math.hypot(tx, ty) || 1.0;
                tx /= len; ty /= len;
                const nx = -ty, ny = tx;

                const t = n > 1 ? i / (n - 1) : 0.5;
                const w = taper
                    ? halfW * (0.40 + 0.60 * Math.pow(Math.sin(Math.PI * clamp(t, 0.05, 0.95)), 0.45))
                    : halfW;
                left.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
                right.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
            }
            right.reverse();
            return left.concat(right);
        }



    function initCache() {
        if (cachedGeos) return cachedGeos;

        const bodyGeo = buildBodySurfaceNets();

        // アウトライン用ジオメトリ（本体）
        const bodyOutGeo = bodyGeo.clone();
        {
            const pos = bodyOutGeo.attributes.position.array;
            const nrm = bodyOutGeo.attributes.normal.array;
            for (let i = 0; i < pos.length; i += 3) {
                pos[i]     += nrm[i] * 0.013;
                pos[i + 1] += nrm[i + 1] * 0.013;
                pos[i + 2] += nrm[i + 2] * 0.013;
            }
        }

        // A. 多層3Dアイ（左 +X -> 右 -X 鏡像）
        const eyeFrame = createTangentFrame(
            new THREE.Vector3(0.04, 0.97, 0.14),
            new THREE.Vector3(0.70, 0.10, 0.71)
        );
        if (eyeFrame.U.z > 0) eyeFrame.U.negate();

        const scleraPoly = [
            [-0.128, -0.048], [-0.005, -0.030], [ 0.120, -0.010], [ 0.088,  0.120]
        ];
        const eyelinerPoly = [
            [-0.154, -0.060], [-0.005, -0.043], [ 0.135, -0.016],
            [ 0.108,  0.150], [ 0.072,  0.132], [-0.040,  0.036]
        ];
        const tearSpikePoly = [
            [-0.006, -0.022], [ 0.074, -0.008], [ 0.030, -0.132]
        ];
        const frownCreasePoly = makeRibbon2D([
            [-0.170, -0.012], [-0.160,  0.022], [-0.150,  0.056]
        ], 0.0044, true);

        const irisOuterPoly = clipPolygon2D(makeEllipse2D(-0.006, 0.022, 0.053, 0.076, 36, -0.08), scleraPoly);
        const irisRubyPoly  = clipPolygon2D(makeEllipse2D(-0.006, 0.022, 0.043, 0.064, 36, -0.08), scleraPoly);
        const pupilPoly     = clipPolygon2D(makeEllipse2D(-0.010, 0.022, 0.019, 0.037, 28, -0.06), scleraPoly);
        const highlightPoly = clipPolygon2D(makeEllipse2D(-0.022, 0.042, 0.0105, 0.013, 18, 0.0), scleraPoly);

        const makePair = (geoL) => ({ L: geoL, R: mirrorGeometryX(geoL) });

        const eyeLinerPair  = makePair(projectPolygonsAnalytical([eyelinerPoly, tearSpikePoly, frownCreasePoly], eyeFrame, 0.0036, 0.017));
        const scleraPair    = makePair(projectPolygonsAnalytical([scleraPoly], eyeFrame, 0.0054, 0.016));
        const irisOuterPair = makePair(projectPolygonsAnalytical([irisOuterPoly], eyeFrame, 0.0072, 0.014));
        const irisRubyPair  = makePair(projectPolygonsAnalytical([irisRubyPoly], eyeFrame, 0.0086, 0.014));
        const pupilPair     = makePair(projectPolygonsAnalytical([pupilPoly], eyeFrame, 0.0100, 0.012));
        const highlightPair = makePair(projectPolygonsAnalytical([highlightPoly], eyeFrame, 0.0115, 0.010));

        const closedLashRibbon = makeRibbon2D([[-0.148, -0.056], [-0.015, -0.032], [ 0.128, -0.008]], 0.0105, true);
        const upperFoldRibbon  = makeRibbon2D([[-0.115, -0.030], [ 0.088,  0.118]], 0.0055, true);
        const closedLidPair    = makePair(projectPolygonsAnalytical([scleraPoly], eyeFrame, 0.0045, 0.017));
        const closedLashPair   = makePair(projectPolygonsAnalytical([closedLashRibbon, upperFoldRibbon, tearSpikePoly, frownCreasePoly], eyeFrame, 0.0068, 0.015));

        // B. への字の口
        const mouthFrame = createTangentFrame(new THREE.Vector3(0.0, 0.90, 0.18), new THREE.Vector3(0.0, -0.20, 0.98));
        mouthFrame.U.set(1, 0, 0);
        mouthFrame.V.copy(new THREE.Vector3().crossVectors(mouthFrame.N, mouthFrame.U).normalize());
        const mPts = [];
        for (let i = 0; i <= 14; i++) {
            const u = -0.102 + (0.204 * i) / 14;
            mPts.push([u, 0.010 - 1.25 * u * u]);
        }
        const mouthGeo = projectPolygonsAnalytical([makeRibbon2D(mPts, 0.0055, true)], mouthFrame, 0.0036, 0.015);

        // C. お腹の赤い3段甲殻
        const bellyCenterY = 0.43;
        const bellyFrame = {
            O: new THREE.Vector3(0, bellyCenterY, 0.78),
            U: new THREE.Vector3(1, 0, 0),
            V: new THREE.Vector3(0, 1, 0),
            W: new THREE.Vector3(0, 0, -1),
            N: new THREE.Vector3(0, 0, 1)
        };
        function buildShieldPoly(inset) {
            const rightPts = [], leftPts = [];
            const yBot = 0.15 + inset * 1.15, yTop = 0.71 - inset * 1.35;
            const steps = 24;
            for (let i = 0; i <= steps; i++) {
                const y = yBot + ((yTop - yBot) * i) / steps;
                let hw;
                if (y >= 0.41) hw = 0.205 * (1.0 - Math.pow(clamp((y - 0.41) / 0.30, 0.0, 1.0), 1.12));
                else hw = 0.205 * (1.0 - 0.85 * Math.pow(clamp((0.41 - y) / 0.26, 0.0, 1.0), 1.45));
                hw = Math.max(0.004, hw - inset);
                const v = y - bellyCenterY;
                if (i === 0 || i === steps) rightPts.push([0.0, v]);
                else { rightPts.push([hw, v]); leftPts.push([-hw, v]); }
            }
            leftPts.reverse();
            return rightPts.concat(leftPts);
        }
        const borderShieldPoly = buildShieldPoly(-0.004);
        const crimsonShieldPoly = buildShieldPoly(0.0075);
        function buildBellyGroove(yLevel) {
            const pts = [];
            for (let i = 0; i <= 16; i++) {
                const u = -0.23 + (0.46 * i) / 16;
                pts.push([u, (yLevel - 0.22 * u * u) - bellyCenterY]);
            }
            return clipPolygon2D(makeRibbon2D(pts, 0.0070, false), borderShieldPoly);
        }
        const bellyBorderGeo  = projectPolygonsAnalytical([borderShieldPoly], bellyFrame, 0.0035, 0.020);
        const bellyCrimsonGeo = projectPolygonsAnalytical([crimsonShieldPoly], bellyFrame, 0.0054, 0.020);
        const bellyGroovesGeo = projectPolygonsAnalytical([buildBellyGroove(0.525), buildBellyGroove(0.335)], bellyFrame, 0.0074, 0.016);

        // D. 4箇所の黒いひし形模様
        const flankFrame = createTangentFrame(new THREE.Vector3(0.05, 0.48, 0.05), new THREE.Vector3(0.92, 0.02, 0.35));
        const cf = Math.cos(0.22), sf = Math.sin(0.22);
        const rotF = (u, v) => [u * cf - v * sf, u * sf + v * cf];
        const flankPair = makePair(projectPolygonsAnalytical([[rotF(0, 0.106), rotF(-0.080, 0), rotF(0, -0.106), rotF(0.080, 0)]], flankFrame, 0.0038, 0.018));

        const backFrame = createTangentFrame(new THREE.Vector3(0.02, 0.68, -0.02), new THREE.Vector3(0.52, 0.06, -0.85));
        const cb = Math.cos(-0.22), sb = Math.sin(-0.22);
        const rotB = (u, v) => [u * cb - v * sb, u * sb + v * cb];
        const backPair = makePair(projectPolygonsAnalytical([[rotB(0, 0.092), rotB(-0.068, 0), rotB(0, -0.092), rotB(0.068, 0)]], backFrame, 0.0038, 0.018));

        // E. 両足先端の白い1本爪
        const clawFrame = createTangentFrame(new THREE.Vector3(0.355, 0.045, 0.10), new THREE.Vector3(0.34, 0.34, 0.88));
        function makeClawCapPoly(scale) {
            const pts = [];
            for (let i = 0; i <= 12; i++) {
                const a = Math.PI * (i / 12);
                pts.push([Math.cos(a) * 0.068 * scale, (0.014 + Math.sin(a) * 0.036) * scale]);
            }
            pts.push([-0.056 * scale, -0.042 * scale], [0, -0.050 * scale], [0.056 * scale, -0.042 * scale]);
            return pts;
        }
        const clawSeamPair  = makePair(projectPolygonsAnalytical([makeClawCapPoly(1.08)], clawFrame, 0.0034, 0.016));
        const clawWhitePair = makePair(projectPolygonsAnalytical([makeClawCapPoly(0.98)], clawFrame, 0.0056, 0.016));

        // F. 扇状尻尾プレート
        const pShape = new THREE.Shape();
        const bw = 0.046, tw = 0.102, pLen = 0.34, cr = 0.022;
        pShape.moveTo(-bw, 0);
        pShape.lineTo(-tw, pLen - cr);
        pShape.quadraticCurveTo(-tw, pLen, -tw + cr, pLen);
        pShape.lineTo(tw - cr, pLen);
        pShape.quadraticCurveTo(tw, pLen, tw, pLen - cr);
        pShape.lineTo(bw, 0);
        pShape.closePath();

        const plateGeo = new THREE.ExtrudeGeometry(pShape, {
            depth: 0.036, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.013, bevelThickness: 0.013
        });
        plateGeo.translate(0, 0, -0.018);
        plateGeo.computeVertexNormals();

        cachedGeos = {
            bodyGeo, bodyOutGeo,
            eyeLinerPair, scleraPair, irisOuterPair, irisRubyPair, pupilPair, highlightPair,
            closedLidPair, closedLashPair,
            mouthGeo, bellyBorderGeo, bellyCrimsonGeo, bellyGroovesGeo,
            flankPair, backPair, clawSeamPair, clawWhitePair, plateGeo
        };
        return cachedGeos;
    }

    /**
     * SAND DUEL 3D 用のヨーギラス3Dモデルインスタンスを生成
     * （向きを -Z 正面へ合わせ、地中潜り時は本体が沈んで本物の角だけが飛び出す）
     */
    function createInstance(teamColorInt) {
        const g = initCache();

        const wrapper = new THREE.Group();
        // ヨーギラス本体コンテナ（+Z向きを -Z向きへ180度回転＆サイズ調整）
        const larvRoot = new THREE.Group();
        larvRoot.rotation.y = Math.PI;
        larvRoot.scale.setScalar(0.86);
        wrapper.add(larvRoot);

        const bodyPivot = new THREE.Group();
        larvRoot.add(bodyPivot);

        const skinMat      = new THREE.MeshStandardMaterial({ color: 0x9ebc74, roughness: 0.66, metalness: 0.02 });
        const outlineMat   = new THREE.MeshBasicMaterial({ color: 0x182012, side: THREE.BackSide });
        const blackEyeMat  = new THREE.MeshStandardMaterial({ color: 0x111310, roughness: 0.48, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        const scleraMat    = new THREE.MeshStandardMaterial({ color: 0xfbfcfd, roughness: 0.22, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const irisOuterMat = new THREE.MeshStandardMaterial({ color: 0xcf1230, roughness: 0.16, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        const irisRubyMat  = new THREE.MeshStandardMaterial({ color: 0xf02446, roughness: 0.14, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
        const pupilMat     = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.10, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
        const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
        const closedLidMat = new THREE.MeshStandardMaterial({ color: 0x9ebc74, roughness: 0.66, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const mouthMat     = new THREE.MeshStandardMaterial({ color: 0x1a2214, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const borderMat    = new THREE.MeshStandardMaterial({ color: 0x1a080c, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        const crimsonMat   = new THREE.MeshStandardMaterial({ color: 0xce1635, roughness: 0.34, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const grooveMat    = new THREE.MeshStandardMaterial({ color: 0x1c070b, roughness: 0.58, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        const diamondMat   = new THREE.MeshStandardMaterial({ color: 0x111312, roughness: 0.60, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const clawSeamMat  = new THREE.MeshStandardMaterial({ color: 0x1b2216, roughness: 0.60, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        const clawWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f6f8, roughness: 0.28, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const teamMat      = new THREE.MeshStandardMaterial({ color: teamColorInt, roughness: 0.78 });

        const bodyMesh = new THREE.Mesh(g.bodyGeo, skinMat);
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        bodyPivot.add(bodyMesh);
        bodyMesh.add(new THREE.Mesh(g.bodyOutGeo, outlineMat));

        const addPair = (parent, pair, mat, order) => {
            const mL = new THREE.Mesh(pair.L, mat);
            const mR = new THREE.Mesh(pair.R, mat);
            mL.renderOrder = order;
            mR.renderOrder = order;
            parent.add(mL, mR);
        };

        const openEyesGroup = new THREE.Group();
        const closedEyesGroup = new THREE.Group();
        closedEyesGroup.visible = false;
        bodyPivot.add(openEyesGroup, closedEyesGroup);

        addPair(openEyesGroup, g.eyeLinerPair, blackEyeMat, 10);
        addPair(openEyesGroup, g.scleraPair, scleraMat, 11);
        addPair(openEyesGroup, g.irisOuterPair, irisOuterMat, 12);
        addPair(openEyesGroup, g.irisRubyPair, irisRubyMat, 13);
        addPair(openEyesGroup, g.pupilPair, pupilMat, 14);
        addPair(openEyesGroup, g.highlightPair, highlightMat, 15);

        addPair(closedEyesGroup, g.closedLidPair, closedLidMat, 11);
        addPair(closedEyesGroup, g.closedLashPair, blackEyeMat, 12);

        const mouthMesh = new THREE.Mesh(g.mouthGeo, mouthMat);
        mouthMesh.renderOrder = 10;
        bodyPivot.add(mouthMesh);

        const mBorder = new THREE.Mesh(g.bellyBorderGeo, borderMat);
        const mCrimson = new THREE.Mesh(g.bellyCrimsonGeo, crimsonMat);
        const mGrooves = new THREE.Mesh(g.bellyGroovesGeo, grooveMat);
        mBorder.renderOrder = 8; mCrimson.renderOrder = 9; mGrooves.renderOrder = 10;
        bodyPivot.add(mBorder, mCrimson, mGrooves);

        addPair(bodyPivot, g.flankPair, diamondMat, 10);
        addPair(bodyPivot, g.backPair, diamondMat, 10);
        addPair(bodyPivot, g.clawSeamPair, clawSeamMat, 8);
        addPair(bodyPivot, g.clawWhitePair, clawWhiteMat, 9);

        // チーム識別用バンダナ風リング（首元）
        const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 18), teamMat);
        scarf.rotation.x = Math.PI / 2;
        scarf.position.y = 0.78;
        bodyPivot.add(scarf);

        // 扇状尻尾プレート6枚
        const tailGroup = new THREE.Group();
        tailGroup.position.set(0, 0.42, -0.40);
        bodyPivot.add(tailGroup);
        const plateAngles = [24, -24, 72, -72, 122, -122];
        const baseFlare = -THREE.MathUtils.degToRad(52);
        const tailAnimItems = [];
        for (let i = 0; i < plateAngles.length; i++) {
            const holder = new THREE.Group();
            holder.rotation.z = THREE.MathUtils.degToRad(plateAngles[i]);
            const flarePivot = new THREE.Group();
            flarePivot.position.set(0, 0.082, -0.02);
            flarePivot.rotation.x = baseFlare;
            const pMesh = new THREE.Mesh(g.plateGeo, skinMat);
            pMesh.castShadow = true;
            flarePivot.add(pMesh);
            holder.add(flarePivot);
            tailGroup.add(holder);
            tailAnimItems.push({ flarePivot, baseFlare, phase: i * 0.65 });
        }

        // 地中潜り時の足元砂盛りクレーター（本物の角の根元を囲む）
        const sandMoundGroup = new THREE.Group();
        const sandMound = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.56, 0.18, 14), teamMat);
        sandMound.position.y = 0.09;
        const sandRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 14), teamMat);
        sandRim.rotation.x = Math.PI / 2;
        sandRim.position.y = 0.16;
        sandMoundGroup.add(sandMound, sandRim);
        sandMoundGroup.visible = false;
        wrapper.add(sandMoundGroup);

        return {
            wrapper,
            larvRoot,
            bodyPivot,
            openEyesGroup,
            closedEyesGroup,
            tailAnimItems,
            sandMoundGroup,
            teamMat,
            burrowBlend: 0,
            posePosY: 0,
            posePosZ: 0,
            poseRotX: 0,
            diveSpin: 0,
            blinkTimer: 0,
            nextBlink: 2.5 + Math.random() * 2.5
        };
    }

    /**
     * 地中潜り・潜伏ジャンプ（ダイブ）・壁登り（角が横向き）＆呼吸・尻尾・まばたきアニメーション更新
     */
    function updateInstance(inst, dt, elapsed, isSubmerged, opts) {
        const isClimbing = !!(opts && opts.isClimbing);
        const onGround = (opts && typeof opts.onGround === 'boolean') ? opts.onGround : true;
        const velY = (opts && typeof opts.velY === 'number') ? opts.velY : 0;

        let targetY = 0;
        let targetZ = 0;
        let targetRotX = 0;
        let showMound = false;
        let moundRotX = 0;
        let moundPosY = 0;
        let moundPosZ = 0;

        if (isSubmerged) {
            if (isClimbing) {
                // 壁登り中：本体を壁側へ沈め、飛び出した頭の角を壁から外側（横向き）に倒す！
                targetY = 0.48;
                targetZ = -0.92;
                targetRotX = -Math.PI * 0.47;
                showMound = true;
                moundRotX = Math.PI * 0.5;
                moundPosY = 0.50;
                moundPosZ = -0.34;
            } else if (!onGround) {
                // 潜伏＋ジャンプ中：進行方向へ角を突き出し、体軸まわりに回転しながら飛び込むドリルダイブ！
                targetY = 0.36;
                targetZ = 0.18;
                // 180度Y反転済みのため負のX回転で角が進行方向(-Z)へ倒れる
                const divePitch = -clamp(1.18 - velY * 0.042, 0.72, 1.55);
                targetRotX = divePitch;
                showMound = false;
            } else {
                // 通常の地上潜伏：頭頂ドームまで地中に沈め、本物の頭の角だけが砂盛りから突き出す
                targetY = -1.16;
                targetZ = 0;
                targetRotX = -0.115;
                showMound = true;
                moundRotX = 0;
                moundPosY = 0;
                moundPosZ = 0;
            }
        }

        const lerpRate = Math.min(1.0, dt * 15.0);
        inst.posePosY += (targetY - inst.posePosY) * lerpRate;
        inst.posePosZ += (targetZ - inst.posePosZ) * lerpRate;
        inst.poseRotX += (targetRotX - inst.poseRotX) * lerpRate;

        inst.larvRoot.position.set(0, inst.posePosY, inst.posePosZ);
        inst.larvRoot.rotation.x = inst.poseRotX;

        // 潜伏ジャンプ中は体軸まわりに高速スピン、着地したら正面へ滑らかに戻す
        if (isSubmerged && !isClimbing && !onGround) {
            inst.diveSpin += dt * 15.5;
            inst.bodyPivot.rotation.y = inst.diveSpin;
        } else {
            inst.diveSpin = 0;
            inst.bodyPivot.rotation.y *= Math.max(0, 1.0 - dt * 16.0);
        }

        const targetB = showMound ? 1.0 : 0.0;
        inst.burrowBlend += (targetB - inst.burrowBlend) * Math.min(1.0, dt * 16.0);
        const b = inst.burrowBlend;

        inst.sandMoundGroup.visible = b > 0.08;
        inst.sandMoundGroup.position.set(0, moundPosY, moundPosZ);
        inst.sandMoundGroup.rotation.x = moundRotX;
        const ms = 0.65 + 0.35 * b;
        inst.sandMoundGroup.scale.set(ms, Math.max(0.05, b), ms);

        // 呼吸＆尻尾揺れ
        const breath = Math.sin(elapsed * 2.6) * 0.014;
        inst.bodyPivot.scale.set(1.0 - breath * 0.3, 1.0 + breath, 1.0 - breath * 0.3);
        for (let i = 0; i < inst.tailAnimItems.length; i++) {
            const item = inst.tailAnimItems[i];
            item.flarePivot.rotation.x = item.baseFlare + Math.sin(elapsed * 2.6 + item.phase) * 0.04;
        }

        // まばたき
        if (elapsed > inst.nextBlink) {
            inst.blinkTimer = 0.16;
            inst.nextBlink = elapsed + 3.0 + Math.random() * 2.8;
        }
        if (inst.blinkTimer > 0) {
            inst.blinkTimer -= dt;
            const closed = inst.blinkTimer > 0.03;
            inst.openEyesGroup.visible = !closed;
            inst.closedEyesGroup.visible = closed;
        } else {
            inst.openEyesGroup.visible = true;
            inst.closedEyesGroup.visible = false;
        }
    }

    global.LarvitarModel = {
        initCache,
        createInstance,
        updateInstance
    };
})(window);
