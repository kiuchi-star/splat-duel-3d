/**
 * js/larvitar.js
 * NO.0246 ヨーギラス 高精細SDFスカルプト＆4大バトル技フルアニメーションモジュール
 * ・独立可動アーム（うちおとす右投げ・ロックブラスト両手掲げ投げ対応）
 * ・開閉口（マッドショット連射時の鮮やかな赤色開口 #dc1c38）
 * ・ドリルライナー（潜伏＋ジャンプ時の角軸高速スピン＆螺旋風圧コーン）
 */
(function (global) {
    'use strict';

    let cachedGeos = null;

        const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
        const lerp = THREE.MathUtils.lerp;

        function smin(a, b, k) {
            const h = Math.max(k - Math.abs(a - b), 0.0) / k;
            return Math.min(a, b) - h * h * k * 0.25;
        }
        function smax(a, b, k) {
            const h = Math.max(k - Math.abs(a - b), 0.0) / k;
            return Math.max(a, b) + h * h * k * 0.25;
        }

        function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
            const x = px - cx, y = py - cy, z = pz - cz;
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

        function bellyShieldDist2D(x, y) {
            if (y > 0.77 || y < 0.09) return 0.2;
            let hw = 0.0;
            if (y >= 0.41) {
                const t = clamp((y - 0.41) / 0.30, 0.0, 1.2);
                hw = 0.205 * (1.0 - Math.pow(t, 1.12));
            } else {
                const t = clamp((0.41 - y) / 0.26, 0.0, 1.2);
                hw = 0.205 * (1.0 - 0.85 * Math.pow(t, 1.45));
            }
            return Math.max(Math.abs(x) - Math.max(0.0, hw), Math.max(y - 0.71, 0.15 - y));
        }

        // ヨーギラス本体SDF（腕は肩ピボット可動メッシュとして独立させ、投げ技で自在に動くように設計）
        function bodySDF(x, y, z) {
            const ax = x < 0.0 ? -x : x;

            const dBelly = sdEllipsoid(x, y, z, 0.0, 0.47, -0.02, 0.44, 0.40, 0.43);
            const dChest = sdEllipsoid(x, y, z, 0.0, 0.75,  0.00, 0.355, 0.32, 0.345);
            const dSpine = sdRoundCone(x, y, z, 0.0, 0.46, -0.04, 0.0, 1.07, 0.00, 0.415, 0.345);

            const dHead   = sdEllipsoid(x, y, z, 0.0, 1.06, 0.03, 0.375, 0.385, 0.395);
            const dMuzzle = sdEllipsoid(x, y, z, 0.0, 0.94, 0.23, 0.290, 0.225, 0.290);

            let d = smin(dBelly, dChest, 0.13);
            d = smin(d, dSpine, 0.11);
            d = smin(d, dHead, 0.105);
            d = smin(d, dMuzzle, 0.105);

            // 顎下のくびれ
            const dJawTuck = sdEllipsoid(x, y, z, 0.0, 0.735, 0.425, 0.26, 0.082, 0.145);
            d = smax(d, -dJawTuck, 0.072);
            d = smax(d, -(y - 0.125), 0.05);

            // 頭頂の扁平ブレード角: (0, 1.30, 0.03) -> 先端 (0, 2.06, -0.22)
            {
                const vy = 0.76, vz = -0.25;
                const vLen2 = vy * vy + vz * vz;
                const tH = clamp(((y - 1.30) * vy + (z - 0.03) * vz) / vLen2, 0.0, 1.0);
                const cy = 1.30 + vy * tH;
                const cz = 0.03 + vz * tH;
                const rx = 0.096 + (0.035 - 0.096) * tH;
                const rz = 0.172 + (0.060 - 0.172) * tH;
                const dxN = x / rx, dyN = (y - cy) / rz, dzN = (z - cz) / rz;
                const dHorn = (Math.sqrt(dxN * dxN + dyN * dyN + dzN * dzN) - 1.0) * rx;
                d = smin(d, dHorn, 0.075);
            }

            // 太もも＆接地足
            const dThigh = sdEllipsoid(ax, y, z, 0.325, 0.34, -0.02, 0.198, 0.245, 0.22);
            let dFoot = sdRoundCone(ax, y * 1.30, z, 0.32, 0.082 * 1.30, -0.02, 0.385, 0.038 * 1.30, 0.225, 0.128, 0.080) / 1.15;
            dFoot = smax(dFoot, -y, 0.012);
            d = smin(d, smin(dThigh, dFoot, 0.06), 0.06);

            // 尻尾コア
            const dTailCore = sdRoundCone(x, y, z, 0.0, 0.42, -0.36, 0.0, 0.46, -0.76, 0.165, 0.044);
            d = smin(d, dTailCore, 0.058);

            // お腹甲殻のわずかな浮き出し
            if (z > 0.18 && y > 0.11 && y < 0.76 && ax < 0.25) {
                const ds = bellyShieldDist2D(x, y);
                if (ds < 0.022) d -= 0.008 * clamp((0.014 - ds) / 0.028, 0.0, 1.0);
            }
            return d;
        }

        function bodyGrad(x, y, z, out) {
            const e = 0.0022;
            const dx = bodySDF(x + e, y, z) - bodySDF(x - e, y, z);
            const dy = bodySDF(x, y + e, z) - bodySDF(x, y - e, z);
            const dz = bodySDF(x, y, z + e) - bodySDF(x, y, z - e);
            const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1.0;
            out[0] = dx / len; out[1] = dy / len; out[2] = dz / len;
        }

        // ============================================================================
        // 2. 高速 Surface Nets メッシュ抽出（iOSでも約25msで完了する pitch=0.032 + 5パススムージング）
        // ============================================================================
        const SN_EDGES = [
            [0,1],[2,3],[4,5],[6,7], [0,2],[1,3],[4,6],[5,7], [0,4],[1,5],[2,6],[3,7]
        ];

        function buildBodyGeometry() {
            const minX = -0.68, maxX = 0.68;
            const minY = -0.05, maxY = 2.20;
            const minZ = -0.88, maxZ = 0.65;
            const pitch = 0.031;

            const nx = Math.round((maxX - minX) / pitch) + 1;
            const ny = Math.round((maxY - minY) / pitch) + 1;
            const nz = Math.round((maxZ - minZ) / pitch) + 1;
            const stepX = (maxX - minX) / (nx - 1);
            const stepY = (maxY - minY) / (ny - 1);
            const stepZ = (maxZ - minZ) / (nz - 1);

            const strideY = nx, strideZ = nx * ny;
            const total = nx * ny * nz;
            const field = new Float32Array(total);
            field.fill(10.0);

            const B = 4;
            const skipT = Math.hypot(B * stepX, B * stepY, B * stepZ) * 2.5;
            for (let bz = 0; bz < Math.ceil(nz / B); bz++) {
                const z0 = bz * B, z1 = Math.min(z0 + B, nz);
                const cz = minZ + ((z0 + z1 - 1) * 0.5) * stepZ;
                for (let by = 0; by < Math.ceil(ny / B); by++) {
                    const y0 = by * B, y1 = Math.min(y0 + B, ny);
                    const cy = minY + ((y0 + y1 - 1) * 0.5) * stepY;
                    for (let bx = 0; bx < Math.ceil(nx / B); bx++) {
                        const x0 = bx * B, x1 = Math.min(x0 + B, nx);
                        const cx = minX + ((x0 + x1 - 1) * 0.5) * stepX;
                        const dc = bodySDF(cx, cy, cz);
                        if (Math.abs(dc) < skipT) {
                            for (let iz = z0; iz < z1; iz++) {
                                const pz = minZ + iz * stepZ, zOff = iz * strideZ;
                                for (let iy = y0; iy < y1; iy++) {
                                    const py = minY + iy * stepY, yzOff = zOff + iy * strideY;
                                    for (let ix = x0; ix < x1; ix++) {
                                        field[yzOff + ix] = bodySDF(minX + ix * stepX, py, pz);
                                    }
                                }
                            }
                        } else {
                            const fv = dc > 0 ? 10.0 : -10.0;
                            for (let iz = z0; iz < z1; iz++) {
                                const zOff = iz * strideZ;
                                for (let iy = y0; iy < y1; iy++) {
                                    const yzOff = zOff + iy * strideY;
                                    for (let ix = x0; ix < x1; ix++) field[yzOff + ix] = fv;
                                }
                            }
                        }
                    }
                }
            }

            const cellVert = new Int32Array(total).fill(-1);
            const verts = [];
            const cVals = new Float32Array(8);
            const cPos = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];

            for (let iz = 0; iz < nz - 1; iz++) {
                const z0 = iz * strideZ, z1 = (iz + 1) * strideZ, pz0 = minZ + iz * stepZ;
                for (let iy = 0; iy < ny - 1; iy++) {
                    const y00 = z0 + iy * strideY, y10 = z0 + (iy + 1) * strideY;
                    const y01 = z1 + iy * strideY, y11 = z1 + (iy + 1) * strideY;
                    const py0 = minY + iy * stepY;
                    for (let ix = 0; ix < nx - 1; ix++) {
                        const v0 = field[y00+ix], v1 = field[y00+ix+1], v2 = field[y10+ix], v3 = field[y10+ix+1];
                        const v4 = field[y01+ix], v5 = field[y01+ix+1], v6 = field[y11+ix], v7 = field[y11+ix+1];
                        let mask = 0;
                        if (v0 < 0) mask |= 1; if (v1 < 0) mask |= 2; if (v2 < 0) mask |= 4; if (v3 < 0) mask |= 8;
                        if (v4 < 0) mask |= 16; if (v5 < 0) mask |= 32; if (v6 < 0) mask |= 64; if (v7 < 0) mask |= 128;
                        if (mask === 0 || mask === 255) continue;

                        cVals[0]=v0; cVals[1]=v1; cVals[2]=v2; cVals[3]=v3;
                        cVals[4]=v4; cVals[5]=v5; cVals[6]=v6; cVals[7]=v7;
                        let sx = 0, sy = 0, sz = 0, cnt = 0;
                        const px0 = minX + ix * stepX;
                        for (let e = 0; e < 12; e++) {
                            const cA = SN_EDGES[e][0], cB = SN_EDGES[e][1];
                            const dA = cVals[cA], dB = cVals[cB];
                            if ((dA < 0) !== (dB < 0)) {
                                const t = dA / (dA - dB);
                                sx += px0 + (cPos[cA][0] + (cPos[cB][0] - cPos[cA][0]) * t) * stepX;
                                sy += py0 + (cPos[cA][1] + (cPos[cB][1] - cPos[cA][1]) * t) * stepY;
                                sz += pz0 + (cPos[cA][2] + (cPos[cB][2] - cPos[cA][2]) * t) * stepZ;
                                cnt++;
                            }
                        }
                        cellVert[y00 + ix] = verts.length / 3;
                        verts.push(sx / cnt, sy / cnt, sz / cnt);
                    }
                }
            }

            const vCount = verts.length / 3;
            const quads = [];
            const maxDeg = 12;
            const adj = new Int32Array(vCount * maxDeg);
            const deg = new Uint8Array(vCount);
            function link(a, b) {
                let da = deg[a], ok = true;
                for (let k = 0; k < da; k++) if (adj[a * maxDeg + k] === b) { ok = false; break; }
                if (ok && da < maxDeg) { adj[a * maxDeg + da] = b; deg[a] = da + 1; }
                let db = deg[b]; ok = true;
                for (let k = 0; k < db; k++) if (adj[b * maxDeg + k] === a) { ok = false; break; }
                if (ok && db < maxDeg) { adj[b * maxDeg + db] = a; deg[b] = db + 1; }
            }

            for (let iz = 1; iz < nz - 1; iz++) {
                const zOff = iz * strideZ;
                for (let iy = 1; iy < ny - 1; iy++) {
                    const yzOff = zOff + iy * strideY;
                    for (let ix = 1; ix < nx - 1; ix++) {
                        const idx = yzOff + ix, d0 = field[idx];
                        if ((d0 < 0) !== (field[idx + 1] < 0)) {
                            const c0 = cellVert[idx - strideY - strideZ], c1 = cellVert[idx - strideZ], c2 = cellVert[idx], c3 = cellVert[idx - strideY];
                            if (c0 >= 0 && c1 >= 0 && c2 >= 0 && c3 >= 0) { quads.push(c0,c1,c2,c3); link(c0,c1); link(c1,c2); link(c2,c3); link(c3,c0); }
                        }
                        if ((d0 < 0) !== (field[idx + strideY] < 0)) {
                            const c0 = cellVert[idx - 1 - strideZ], c1 = cellVert[idx - 1], c2 = cellVert[idx], c3 = cellVert[idx - strideZ];
                            if (c0 >= 0 && c1 >= 0 && c2 >= 0 && c3 >= 0) { quads.push(c0,c1,c2,c3); link(c0,c1); link(c1,c2); link(c2,c3); link(c3,c0); }
                        }
                        if ((d0 < 0) !== (field[idx + strideZ] < 0)) {
                            const c0 = cellVert[idx - 1 - strideY], c1 = cellVert[idx - strideY], c2 = cellVert[idx], c3 = cellVert[idx - 1];
                            if (c0 >= 0 && c1 >= 0 && c2 >= 0 && c3 >= 0) { quads.push(c0,c1,c2,c3); link(c0,c1); link(c1,c2); link(c2,c3); link(c3,c0); }
                        }
                    }
                }
            }

            const pos = new Float32Array(verts);
            const tmp = new Float32Array(pos.length);
            const g = [0, 0, 0];

            for (let pass = 0; pass < 5; pass++) {
                for (let i = 0; i < vCount; i++) {
                    const cnt = deg[i], i3 = i * 3;
                    const px = pos[i3], py = pos[i3+1], pz = pos[i3+2];
                    if (!cnt) { tmp[i3]=px; tmp[i3+1]=py; tmp[i3+2]=pz; continue; }
                    let ax = 0, ay = 0, az = 0;
                    for (let k = 0; k < cnt; k++) {
                        const n3 = adj[i * maxDeg + k] * 3;
                        ax += pos[n3]; ay += pos[n3+1]; az += pos[n3+2];
                    }
                    const dx = ax / cnt - px, dy = ay / cnt - py, dz = az / cnt - pz;
                    bodyGrad(px, py, pz, g);
                    const dot = dx * g[0] + dy * g[1] + dz * g[2];
                    tmp[i3]   = px + (dx - dot * g[0]) * 0.52;
                    tmp[i3+1] = py + (dy - dot * g[1]) * 0.52;
                    tmp[i3+2] = pz + (dz - dot * g[2]) * 0.52;
                }
                pos.set(tmp);
            }

            for (let pr = 0; pr < 3; pr++) {
                for (let i = 0; i < vCount; i++) {
                    const i3 = i * 3;
                    const px = pos[i3], py = pos[i3+1], pz = pos[i3+2];
                    const d = clamp(bodySDF(px, py, pz), -stepX * 0.85, stepX * 0.85);
                    bodyGrad(px, py, pz, g);
                    pos[i3] = px - d * g[0]; pos[i3+1] = py - d * g[1]; pos[i3+2] = pz - d * g[2];
                }
            }

            const normals = new Float32Array(pos.length);
            for (let i = 0; i < vCount; i++) {
                const i3 = i * 3;
                bodyGrad(pos[i3], pos[i3+1], pos[i3+2], g);
                normals[i3] = g[0]; normals[i3+1] = g[1]; normals[i3+2] = g[2];
            }

            const numQ = quads.length / 4;
            const indices = new Uint32Array(numQ * 6);
            let ptr = 0;
            for (let q = 0; q < numQ; q++) {
                const q4 = q * 4;
                const i0 = quads[q4], i1 = quads[q4+1], i2 = quads[q4+2], i3 = quads[q4+3];
                const p0x = pos[i0*3], p0y = pos[i0*3+1], p0z = pos[i0*3+2];
                const e1x = pos[i1*3]-p0x, e1y = pos[i1*3+1]-p0y, e1z = pos[i1*3+2]-p0z;
                const e2x = pos[i2*3]-p0x, e2y = pos[i2*3+1]-p0y, e2z = pos[i2*3+2]-p0z;
                const cx = e1y*e2z - e1z*e2y, cy = e1z*e2x - e1x*e2z, cz = e1x*e2y - e1y*e2x;
                const nxA = normals[i0*3]+normals[i1*3]+normals[i2*3]+normals[i3*3];
                const nyA = normals[i0*3+1]+normals[i1*3+1]+normals[i2*3+1]+normals[i3*3+1];
                const nzA = normals[i0*3+2]+normals[i1*3+2]+normals[i2*3+2]+normals[i3*3+2];
                if (cx*nxA + cy*nyA + cz*nzA >= 0) {
                    indices[ptr++]=i0; indices[ptr++]=i1; indices[ptr++]=i2;
                    indices[ptr++]=i0; indices[ptr++]=i2; indices[ptr++]=i3;
                } else {
                    indices[ptr++]=i0; indices[ptr++]=i2; indices[ptr++]=i1;
                    indices[ptr++]=i0; indices[ptr++]=i3; indices[ptr++]=i2;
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
        // 3. 解析的SDF曲面投影エンジン（目・逆三角スパイク・お腹3段甲殻・黒ひし形・開閉口・白爪を完全密着）
        // ============================================================================
        function signedArea2D(poly) {
            let a = 0;
            for (let i = 0; i < poly.length; i++) {
                const p = poly[i], q = poly[(i + 1) % poly.length];
                a += p[0] * q[1] - q[0] * p[1];
            }
            return a * 0.5;
        }

        function cleanPoly2D(raw) {
            if (!raw || raw.length < 3) return [];
            const d = [];
            for (let i = 0; i < raw.length; i++) {
                const p = raw[i];
                if (!d.length || Math.hypot(p[0] - d[d.length - 1][0], p[1] - d[d.length - 1][1]) > 1e-4) {
                    d.push([p[0], p[1]]);
                }
            }
            if (d.length > 1 && Math.hypot(d[0][0] - d[d.length - 1][0], d[0][1] - d[d.length - 1][1]) <= 1e-4) d.pop();
            if (d.length < 3) return [];
            const area = signedArea2D(d);
            if (Math.abs(area) < 1e-6) return [];
            if (area < 0) d.reverse();
            return d;
        }

        function clipPolygon2D(subjRaw, clipRaw) {
            const clip = cleanPoly2D(clipRaw);
            let out = cleanPoly2D(subjRaw);
            if (clip.length < 3 || out.length < 3) return [];
            for (let i = 0; i < clip.length; i++) {
                const a = clip[i], b = clip[(i + 1) % clip.length];
                const abx = b[0] - a[0], aby = b[1] - a[1];
                const inp = out; out = [];
                if (!inp.length) break;
                let S = inp[inp.length - 1];
                let sIn = (abx * (S[1] - a[1]) - aby * (S[0] - a[0])) >= -1e-8;
                for (let j = 0; j < inp.length; j++) {
                    const E = inp[j];
                    const eIn = (abx * (E[1] - a[1]) - aby * (E[0] - a[0])) >= -1e-8;
                    if (eIn !== sIn) {
                        const dx1 = E[0] - S[0], dy1 = E[1] - S[1];
                        const den = dx1 * aby - dy1 * abx;
                        const t = Math.abs(den) < 1e-10 ? 0.5 : clamp(((a[0] - S[0]) * aby - (a[1] - S[1]) * abx) / den, 0, 1);
                        out.push([S[0] + t * dx1, S[1] + t * dy1]);
                    }
                    if (eIn) out.push(E);
                    S = E; sIn = eIn;
                }
            }
            return cleanPoly2D(out);
        }

        function createTangentFrame(center, normalDir) {
            const N = normalDir.clone().normalize();
            const up = Math.abs(N.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
            const U = new THREE.Vector3().crossVectors(up, N).normalize();
            const V = new THREE.Vector3().crossVectors(N, U).normalize();
            const O = center.clone().addScaledVector(N, 0.75);
            const W = N.clone().negate();
            return { O, U, V, W, N };
        }

        function projectPolygonsAnalytical(polys2D, frame, offset = 0.0045, maxEdge = 0.022) {
            let tris = [];
            for (let p = 0; p < polys2D.length; p++) {
                const clean = cleanPoly2D(polys2D[p]);
                if (clean.length < 3) continue;
                const vecs = clean.map((pt) => new THREE.Vector2(pt[0], pt[1]));
                const faces = THREE.ShapeUtils.triangulateShape(vecs, []);
                for (let f = 0; f < faces.length; f++) {
                    tris.push([clean[faces[f][0]], clean[faces[f][1]], clean[faces[f][2]]]);
                }
            }
            for (let pass = 0; pass < 4; pass++) {
                const next = [];
                let splits = 0;
                for (let i = 0; i < tris.length; i++) {
                    const [a, b, c] = tris[i];
                    const dab = Math.hypot(b[0]-a[0], b[1]-a[1]);
                    const dbc = Math.hypot(c[0]-b[0], c[1]-b[1]);
                    const dca = Math.hypot(a[0]-c[0], a[1]-c[1]);
                    const mD = Math.max(dab, dbc, dca);
                    if (mD <= maxEdge) { next.push(tris[i]); continue; }
                    splits++;
                    if (dab >= dbc && dab >= dca) {
                        const m = [(a[0]+b[0])*0.5, (a[1]+b[1])*0.5];
                        next.push([a, m, c], [m, b, c]);
                    } else if (dbc >= dab && dbc >= dca) {
                        const m = [(b[0]+c[0])*0.5, (b[1]+c[1])*0.5];
                        next.push([b, m, a], [m, c, a]);
                    } else {
                        const m = [(c[0]+a[0])*0.5, (c[1]+a[1])*0.5];
                        next.push([c, m, b], [m, a, b]);
                    }
                }
                tris = next;
                if (!splits) break;
            }

            const vMap = new Map();
            const uvs = [];
            const indices = [];
            for (let i = 0; i < tris.length; i++) {
                const idx = [0, 0, 0];
                for (let k = 0; k < 3; k++) {
                    const pt = tris[i][k];
                    const key = Math.round(pt[0]*100000) + '_' + Math.round(pt[1]*100000);
                    let vi = vMap.get(key);
                    if (vi === undefined) { vi = uvs.length; uvs.push(pt); vMap.set(key, vi); }
                    idx[k] = vi;
                }
                if (idx[0] !== idx[1] && idx[1] !== idx[2] && idx[2] !== idx[0]) {
                    indices.push(idx[0], idx[1], idx[2]);
                }
            }

            const positions = new Float32Array(uvs.length * 3);
            const normals = new Float32Array(uvs.length * 3);
            const g = [0, 0, 0];

            for (let i = 0; i < uvs.length; i++) {
                const u = uvs[i][0], v = uvs[i][1];
                let px = frame.O.x + u * frame.U.x + v * frame.V.x;
                let py = frame.O.y + u * frame.U.y + v * frame.V.y;
                let pz = frame.O.z + u * frame.U.z + v * frame.V.z;

                for (let s = 0; s < 22; s++) {
                    const d = bodySDF(px, py, pz);
                    if (Math.abs(d) < 0.0006) break;
                    px += frame.W.x * d * 0.85;
                    py += frame.W.y * d * 0.85;
                    pz += frame.W.z * d * 0.85;
                }
                for (let n = 0; n < 3; n++) {
                    const d = bodySDF(px, py, pz);
                    bodyGrad(px, py, pz, g);
                    px -= d * g[0]; py -= d * g[1]; pz -= d * g[2];
                }
                bodyGrad(px, py, pz, g);
                positions[i*3]   = px + g[0] * offset;
                positions[i*3+1] = py + g[1] * offset;
                positions[i*3+2] = pz + g[2] * offset;
                normals[i*3] = g[0]; normals[i*3+1] = g[1]; normals[i*3+2] = g[2];
            }

            for (let t = 0; t < indices.length; t += 3) {
                const i0 = indices[t], i1 = indices[t+1], i2 = indices[t+2];
                const p0x = positions[i0*3], p0y = positions[i0*3+1], p0z = positions[i0*3+2];
                const e1x = positions[i1*3]-p0x, e1y = positions[i1*3+1]-p0y, e1z = positions[i1*3+2]-p0z;
                const e2x = positions[i2*3]-p0x, e2y = positions[i2*3+1]-p0y, e2z = positions[i2*3+2]-p0z;
                const cx = e1y*e2z - e1z*e2y, cy = e1z*e2x - e1x*e2z, cz = e1x*e2y - e1y*e2x;
                const nxA = normals[i0*3]+normals[i1*3]+normals[i2*3];
                const nyA = normals[i0*3+1]+normals[i1*3+1]+normals[i2*3+1];
                const nzA = normals[i0*3+2]+normals[i1*3+2]+normals[i2*3+2];
                if (cx*nxA + cy*nyA + cz*nzA < 0) { indices[t+1] = i2; indices[t+2] = i1; }
            }

            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
            geo.setIndex(indices);
            geo.computeBoundingSphere();
            return geo;
        }

        function mirrorGeometryX(src) {
            const dst = src.clone();
            const pos = dst.attributes.position.array;
            const nrm = dst.attributes.normal.array;
            for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; nrm[i] = -nrm[i]; }
            if (dst.index) {
                const idx = dst.index.array;
                for (let i = 0; i < idx.length; i += 3) { const tmp = idx[i+1]; idx[i+1] = idx[i+2]; idx[i+2] = tmp; }
            }
            dst.computeBoundingSphere();
            return dst;
        }

        function makeEllipse2D(cu, cv, ru, rv, segs = 28, tilt = 0) {
            const pts = [], c = Math.cos(tilt), s = Math.sin(tilt);
            for (let i = 0; i < segs; i++) {
                const a = (i / segs) * Math.PI * 2;
                const u = Math.cos(a) * ru, v = Math.sin(a) * rv;
                pts.push([cu + u * c - v * s, cv + u * s + v * c]);
            }
            return pts;
        }

        function makeRibbon2D(pts, halfW, taper = true) {
            const left = [], right = [], n = pts.length;
            for (let i = 0; i < n; i++) {
                const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
                let tx = p1[0] - p0[0], ty = p1[1] - p0[1];
                const len = Math.hypot(tx, ty) || 1;
                tx /= len; ty /= len;
                const nx = -ty, ny = tx;
                const t = n > 1 ? i / (n - 1) : 0.5;
                const w = taper ? halfW * (0.38 + 0.62 * Math.pow(Math.sin(Math.PI * clamp(t, 0.05, 0.95)), 0.45)) : halfW;
                left.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
                right.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
            }
            right.reverse();
            return left.concat(right);
        }



    const HORN_BACK_ANGLE = Math.atan2(0.25, 0.76);
    const HORN_LOCAL_AXIS = new THREE.Vector3(0, 0.76, -0.25).normalize();

    function createFinArmGeometry(len = 0.32) {
        const geo = new THREE.SphereGeometry(1.0, 18, 14);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const t = (y + 1.0) * 0.5;
            const rScale = lerp(0.115, 0.036, Math.pow(t, 0.85));
            const py = t * len - 0.03;
            pos.setXYZ(i, x * rScale * 0.85, py, z * rScale * 1.12);
        }
        geo.computeVertexNormals();
        return geo;
    }

    function createHugeRockGeometry(radius = 0.48) {
        const geo = new THREE.IcosahedronGeometry(radius, 1);
        const rp = geo.attributes.position;
        for (let i = 0; i < rp.count; i++) {
            const vx = rp.getX(i), vy = rp.getY(i), vz = rp.getZ(i);
            const jag = 0.88 + 0.22 * Math.sin(vx * 9.2 + vy * 6.5) * Math.cos(vz * 8.4 - vx * 5.1);
            rp.setXYZ(i, vx * jag * 1.06, vy * jag * 0.94, vz * jag * 1.02);
        }
        geo.computeVertexNormals();
        return geo;
    }

    function initCache() {
        if (cachedGeos) return cachedGeos;

        const bodyGeo = buildBodyGeometry();

        const bodyOutGeo = bodyGeo.clone();
        {
            const pos = bodyOutGeo.attributes.position.array;
            const nrm = bodyOutGeo.attributes.normal.array;
            for (let i = 0; i < pos.length; i += 3) {
                pos[i]     += nrm[i] * 0.018;
                pos[i + 1] += nrm[i + 1] * 0.018;
                pos[i + 2] += nrm[i + 2] * 0.018;
            }
        }

        const armGeo = createFinArmGeometry(0.32);
        const armOutGeo = armGeo.clone();
        {
            const pos = armOutGeo.attributes.position.array;
            const nrm = armOutGeo.attributes.normal.array;
            for (let i = 0; i < pos.length; i += 3) {
                pos[i]     += nrm[i] * 0.014;
                pos[i + 1] += nrm[i + 1] * 0.014;
                pos[i + 2] += nrm[i + 2] * 0.014;
            }
        }

        // 多層3Dアイ
        const eyeFrame = createTangentFrame(
            new THREE.Vector3(0.04, 0.97, 0.14),
            new THREE.Vector3(0.70, 0.10, 0.71)
        );
        if (eyeFrame.U.z > 0) eyeFrame.U.negate();

        const scleraPoly = [[-0.128, -0.048], [-0.005, -0.030], [0.120, -0.010], [0.088, 0.120]];
        const eyelinerPoly = [[-0.154, -0.060], [-0.005, -0.043], [0.135, -0.016], [0.108, 0.150], [0.072, 0.132], [-0.040, 0.036]];
        const tearSpikePoly = [[-0.006, -0.022], [0.074, -0.008], [0.030, -0.132]];
        const frownPoly = makeRibbon2D([[-0.170, -0.012], [-0.160, 0.022], [-0.150, 0.056]], 0.0044, true);

        const irisOuterPoly = clipPolygon2D(makeEllipse2D(-0.006, 0.022, 0.053, 0.076, 28, -0.08), scleraPoly);
        const irisRubyPoly  = clipPolygon2D(makeEllipse2D(-0.006, 0.022, 0.042, 0.062, 28, -0.08), scleraPoly);
        const pupilPoly     = clipPolygon2D(makeEllipse2D(-0.010, 0.022, 0.019, 0.037, 22, -0.06), scleraPoly);
        const highlightPoly = clipPolygon2D(makeEllipse2D(-0.022, 0.042, 0.0105, 0.013, 14, 0.0), scleraPoly);

        const makePair = (geoL) => ({ L: geoL, R: mirrorGeometryX(geoL) });

        const eyeLinerPair  = makePair(projectPolygonsAnalytical([eyelinerPoly, tearSpikePoly, frownPoly], eyeFrame, 0.0036));
        const scleraPair    = makePair(projectPolygonsAnalytical([scleraPoly], eyeFrame, 0.0054));
        const irisOuterPair = makePair(projectPolygonsAnalytical([irisOuterPoly], eyeFrame, 0.0072));
        const irisRubyPair  = makePair(projectPolygonsAnalytical([irisRubyPoly], eyeFrame, 0.0086));
        const pupilPair     = makePair(projectPolygonsAnalytical([pupilPoly], eyeFrame, 0.0100));
        const highlightPair = makePair(projectPolygonsAnalytical([highlightPoly], eyeFrame, 0.0114));

        const closedLinePoly = makeRibbon2D([[-0.135, -0.048], [-0.005, -0.026], [0.126, -0.006]], 0.0085, true);
        const closedLidPair  = makePair(projectPolygonsAnalytical([scleraPoly], eyeFrame, 0.0058));
        const closedLashPair = makePair(projectPolygonsAnalytical([closedLinePoly, tearSpikePoly, frownPoly], eyeFrame, 0.0076));

        // 開閉口
        const mouthFrame = createTangentFrame(new THREE.Vector3(0.0, 0.89, 0.19), new THREE.Vector3(0.0, -0.22, 0.97));
        mouthFrame.U.set(1, 0, 0);
        mouthFrame.V.copy(new THREE.Vector3().crossVectors(mouthFrame.N, mouthFrame.U).normalize());
        const closedMPts = [];
        for (let i = 0; i <= 12; i++) {
            const u = -0.102 + (0.204 * i) / 12;
            closedMPts.push([u, 0.010 - 1.25 * u * u]);
        }
        const closedMouthGeo = projectPolygonsAnalytical([makeRibbon2D(closedMPts, 0.0058, true)], mouthFrame, 0.0038);
        const openRimGeo     = projectPolygonsAnalytical([makeEllipse2D(0, -0.016, 0.118, 0.080, 24, 0)], mouthFrame, 0.0040, 0.018);
        const openCavityGeo  = projectPolygonsAnalytical([makeEllipse2D(0, -0.016, 0.107, 0.069, 24, 0)], mouthFrame, 0.0062, 0.018);

        // お腹3段赤甲殻
        const byC = 0.43;
        const bFrame = {
            O: new THREE.Vector3(0, byC, 0.78),
            U: new THREE.Vector3(1, 0, 0), V: new THREE.Vector3(0, 1, 0),
            W: new THREE.Vector3(0, 0, -1), N: new THREE.Vector3(0, 0, 1)
        };
        function shieldPoly(inset) {
            const rP = [], lP = [];
            const yB = 0.15 + inset * 1.15, yT = 0.71 - inset * 1.35;
            for (let i = 0; i <= 20; i++) {
                const y = yB + ((yT - yB) * i) / 20;
                let hw = y >= 0.41
                    ? 0.205 * (1.0 - Math.pow(clamp((y - 0.41) / 0.30, 0, 1), 1.12))
                    : 0.205 * (1.0 - 0.85 * Math.pow(clamp((0.41 - y) / 0.26, 0, 1), 1.45));
                hw = Math.max(0.004, hw - inset);
                const v = y - byC;
                if (i === 0 || i === 20) rP.push([0, v]);
                else { rP.push([hw, v]); lP.push([-hw, v]); }
            }
            lP.reverse();
            return rP.concat(lP);
        }
        const borderP = shieldPoly(-0.004);
        const redP = shieldPoly(0.0075);
        function grooveP(yLv) {
            const pts = [];
            for (let i = 0; i <= 14; i++) {
                const u = -0.23 + (0.46 * i) / 14;
                pts.push([u, yLv - 0.22 * u * u - byC]);
            }
            return clipPolygon2D(makeRibbon2D(pts, 0.0072, false), borderP);
        }
        const bellyBorderGeo  = projectPolygonsAnalytical([borderP], bFrame, 0.0035);
        const bellyCrimsonGeo = projectPolygonsAnalytical([redP], bFrame, 0.0054);
        const bellyGroovesGeo = projectPolygonsAnalytical([grooveP(0.525), grooveP(0.335)], bFrame, 0.0074);

        // 4黒ひし形
        const fFrame = createTangentFrame(new THREE.Vector3(0.05, 0.48, 0.05), new THREE.Vector3(0.92, 0.02, 0.35));
        const cf = Math.cos(0.22), sf = Math.sin(0.22);
        const rotF = (u, v) => [u * cf - v * sf, u * sf + v * cf];
        const flankPair = makePair(projectPolygonsAnalytical([[rotF(0,0.105), rotF(-0.078,0), rotF(0,-0.105), rotF(0.078,0)]], fFrame, 0.0038));

        const bkFrame = createTangentFrame(new THREE.Vector3(0.02, 0.68, -0.02), new THREE.Vector3(0.52, 0.06, -0.85));
        const cb = Math.cos(-0.22), sb = Math.sin(-0.22);
        const rotB = (u, v) => [u * cb - v * sb, u * sb + v * cb];
        const backPair = makePair(projectPolygonsAnalytical([[rotB(0,0.092), rotB(-0.068,0), rotB(0,-0.092), rotB(0.068,0)]], bkFrame, 0.0038));

        // 白い爪
        const cFrame = createTangentFrame(new THREE.Vector3(0.382, 0.048, 0.225), new THREE.Vector3(0.28, 0.42, 0.86));
        function clawPoly(sc) {
            const pts = [];
            for (let i = 0; i <= 10; i++) {
                const a = Math.PI * (i / 10);
                pts.push([Math.cos(a) * 0.068 * sc, (0.014 + Math.sin(a) * 0.036) * sc]);
            }
            pts.push([-0.056 * sc, -0.042 * sc], [0, -0.050 * sc], [0.056 * sc, -0.042 * sc]);
            return pts;
        }
        const clawSeamPair  = makePair(projectPolygonsAnalytical([clawPoly(1.06)], cFrame, 0.0032, 0.018));
        const clawWhitePair = makePair(projectPolygonsAnalytical([clawPoly(0.92)], cFrame, 0.0052, 0.018));

        // 扇状尻尾プレート
        const pShape = new THREE.Shape();
        const bw = 0.042, tw = 0.092, pLen = 0.33, cr = 0.018;
        pShape.moveTo(-bw, 0);
        pShape.lineTo(-tw, pLen - cr);
        pShape.quadraticCurveTo(-tw, pLen, -tw + cr, pLen);
        pShape.lineTo(tw - cr, pLen);
        pShape.quadraticCurveTo(tw, pLen, tw, pLen - cr);
        pShape.lineTo(bw, 0);
        pShape.closePath();

        const plateGeo = new THREE.ExtrudeGeometry(pShape, {
            depth: 0.032, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.011, bevelThickness: 0.011
        });
        plateGeo.translate(0, 0, -0.016);
        plateGeo.computeVertexNormals();

        // 技用共有ジオメトリ
        const hugeRockGeo = createHugeRockGeometry(0.48);
        const hugeRockCrackGeo = hugeRockGeo.clone();
        hugeRockCrackGeo.scale(1.018, 1.018, 1.018);
        const smackStoneGeo = new THREE.OctahedronGeometry(0.17, 0);
        const drillConeGeo = new THREE.ConeGeometry(0.50, 1.58, 20, 3, true);
        const drillSolidGeo = new THREE.ConeGeometry(0.40, 1.40, 20, 1, true);

        // アイアンテール用：巨大尻尾コア＆巨大扇状プレート＆三日月斬撃アーク
        const giantTailCoreGeo = new THREE.ConeGeometry(0.18, 1.32, 12);
        giantTailCoreGeo.translate(0, 0.66, 0);
        giantTailCoreGeo.rotateX(-Math.PI * 0.5);

        const gpShape = new THREE.Shape();
        const gBw = 0.082, gTw = 0.235, gLen = 1.18, gCr = 0.042;
        gpShape.moveTo(-gBw, 0);
        gpShape.lineTo(-gTw, gLen - gCr);
        gpShape.quadraticCurveTo(-gTw, gLen, -gTw + gCr, gLen);
        gpShape.lineTo(gTw - gCr, gLen);
        gpShape.quadraticCurveTo(gTw, gLen, gTw, gLen - gCr);
        gpShape.lineTo(gBw, 0);
        gpShape.closePath();
        const giantTailPlateGeo = new THREE.ExtrudeGeometry(gpShape, {
            depth: 0.052, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.016, bevelThickness: 0.016
        });
        giantTailPlateGeo.translate(0, 0, -0.026);

        // 三日月斬撃アークジオメトリ
        const slashSegs = 28;
        const sPos = [], sCol = [], sIdx = [];
        const spanRad = Math.PI * 1.24;
        for (let i = 0; i <= slashSegs; i++) {
            const f = i / slashSegs;
            const ang = -spanRad * 0.5 + f * spanRad;
            const env = Math.sin(f * Math.PI);
            const rInner = 0.68 + (1.0 - env) * 0.14;
            const rOuter = 0.68 + env * 0.52 + 0.16;
            sPos.push(Math.cos(ang) * rInner, 0, Math.sin(ang) * rInner);
            sPos.push(Math.cos(ang) * rOuter, 0, Math.sin(ang) * rOuter);
            const glow = Math.pow(env, 0.72);
            sCol.push(0.20 * glow, 0.68 * glow, 1.00 * glow);
            sCol.push(0.92 * glow, 0.98 * glow, 1.00 * glow);
        }
        for (let i = 0; i < slashSegs; i++) {
            const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
            sIdx.push(a, b, d, a, d, c);
        }
        const slashArcGeo = new THREE.BufferGeometry();
        slashArcGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
        slashArcGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));
        slashArcGeo.setIndex(sIdx);

        // ハードローラー用：青白＆シアンブルー回転オーラリング＆ワイヤーフレーム球
        const rollerRingGeo = new THREE.TorusGeometry(0.56, 0.036, 8, 28);
        const rollerShellGeo = new THREE.IcosahedronGeometry(0.58, 1);

        cachedGeos = {
            bodyGeo, bodyOutGeo, armGeo, armOutGeo,
            eyeLinerPair, scleraPair, irisOuterPair, irisRubyPair, pupilPair, highlightPair,
            closedLidPair, closedLashPair,
            closedMouthGeo, openRimGeo, openCavityGeo,
            bellyBorderGeo, bellyCrimsonGeo, bellyGroovesGeo,
            flankPair, backPair, clawSeamPair, clawWhitePair, plateGeo,
            hugeRockGeo, hugeRockCrackGeo, smackStoneGeo, drillConeGeo, drillSolidGeo,
            giantTailCoreGeo, giantTailPlateGeo, slashArcGeo, rollerRingGeo, rollerShellGeo
        };
        return cachedGeos;
    }

    function createInstance(teamColorInt) {
        const g = initCache();

        const wrapper = new THREE.Group();
        // ヨーギラス本体コンテナ（+Z向きをゲーム正面 -Z向きへ180度回転＆サイズ調整）
        const larvRoot = new THREE.Group();
        larvRoot.rotation.y = Math.PI;
        larvRoot.scale.setScalar(0.86);
        wrapper.add(larvRoot);

        // 重心ピボット (y = 0.95) -> ドリルスピンピボット -> 実寸本体ピボット (y = -0.95)
        const actionPivot = new THREE.Group();
        actionPivot.position.set(0, 0.95, 0);
        larvRoot.add(actionPivot);

        const spinPivot = new THREE.Group();
        actionPivot.add(spinPivot);

        const bodyPivot = new THREE.Group();
        bodyPivot.position.set(0, -0.95, 0);
        spinPivot.add(bodyPivot);

        const skinMat      = new THREE.MeshStandardMaterial({ color: 0x9cb870, roughness: 0.65, metalness: 0.02 });
        const outlineMat   = new THREE.MeshBasicMaterial({ color: teamColorInt, side: THREE.BackSide });
        const blackEyeMat  = new THREE.MeshStandardMaterial({ color: 0x111310, roughness: 0.48, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        const scleraMat    = new THREE.MeshStandardMaterial({ color: 0xfbfcfd, roughness: 0.22, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const irisOuterMat = new THREE.MeshStandardMaterial({ color: 0xcf1230, roughness: 0.20, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        const irisRubyMat  = new THREE.MeshStandardMaterial({ color: 0xf02446, roughness: 0.18, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
        const pupilMat     = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.12, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
        const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
        const closedLidMat = new THREE.MeshStandardMaterial({ color: 0x9cb870, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        const mouthMat     = new THREE.MeshStandardMaterial({ color: 0x1a2214, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const openRimMat   = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        const openCavMat   = new THREE.MeshStandardMaterial({ color: 0xdc1c38, emissive: 0x5c0814, emissiveIntensity: 0.42, roughness: 0.36, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
        const borderMat    = new THREE.MeshStandardMaterial({ color: 0x1a080c, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        const crimsonMat   = new THREE.MeshStandardMaterial({ color: 0xce1635, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const grooveMat    = new THREE.MeshStandardMaterial({ color: 0x18070a, roughness: 0.58, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        const diamondMat   = new THREE.MeshStandardMaterial({ color: 0x121412, roughness: 0.60, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const clawSeamMat  = new THREE.MeshStandardMaterial({ color: 0x182012, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        const clawWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f7f4, roughness: 0.28, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        const teamMat      = new THREE.MeshStandardMaterial({ color: teamColorInt, roughness: 0.78 });

        const bodyMesh = new THREE.Mesh(g.bodyGeo, skinMat);
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        bodyPivot.add(bodyMesh);
        bodyMesh.add(new THREE.Mesh(g.bodyOutGeo, outlineMat));

        // 独立可動アーム（左 +X / 右 -X）
        const leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(0.33, 0.72, 0.08);
        const leftArmMesh = new THREE.Mesh(g.armGeo, skinMat);
        leftArmMesh.castShadow = true;
        leftArmMesh.add(new THREE.Mesh(g.armOutGeo, outlineMat));
        leftArmPivot.add(leftArmMesh);
        bodyPivot.add(leftArmPivot);

        const rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(-0.33, 0.72, 0.08);
        const rightArmMesh = new THREE.Mesh(g.armGeo, skinMat);
        rightArmMesh.castShadow = true;
        rightArmMesh.add(new THREE.Mesh(g.armOutGeo, outlineMat));
        rightArmPivot.add(rightArmMesh);
        bodyPivot.add(rightArmPivot);

        // うちおとす用：右手に握る発光石
        const smackStoneMat = new THREE.MeshStandardMaterial({
            color: 0xf6ad55, emissive: 0xffb74d, emissiveIntensity: 1.1, roughness: 0.28, flatShading: true
        });
        const smackStone = new THREE.Mesh(g.smackStoneGeo, smackStoneMat);
        smackStone.position.set(0, 0.30, 0);
        smackStone.visible = false;
        rightArmPivot.add(smackStone);

        // ロックブラスト用：頭上に両手で掲げる特大ゴツゴツ岩（赤熱マグマ亀裂付き）
        const heldRockGroup = new THREE.Group();
        heldRockGroup.position.set(0, 1.66, 0.24);
        heldRockGroup.visible = false;
        const heldRockCore = new THREE.Mesh(g.hugeRockGeo, new THREE.MeshStandardMaterial({
            color: 0x4b362f, emissive: 0xe53e1a, emissiveIntensity: 0.55, roughness: 0.82, flatShading: true
        }));
        const heldRockCrack = new THREE.Mesh(g.hugeRockCrackGeo, new THREE.MeshBasicMaterial({
            color: 0xff8c2b, wireframe: true, transparent: true, opacity: 0.92
        }));
        heldRockGroup.add(heldRockCore, heldRockCrack);
        bodyPivot.add(heldRockGroup);

        // ドリルライナー用：角の先端を包む二重螺旋風圧コーン（角軸 HORN_LOCAL_AXIS に沿って配置）
        const drillAuraGroup = new THREE.Group();
        drillAuraGroup.position.set(0, 1.88, -0.18);
        drillAuraGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), HORN_LOCAL_AXIS);
        drillAuraGroup.visible = false;
        const drillConeMesh = new THREE.Mesh(g.drillConeGeo, new THREE.MeshBasicMaterial({
            color: 0xe2f6ff, wireframe: true, transparent: true, opacity: 0.78
        }));
        const drillSolidMesh = new THREE.Mesh(g.drillSolidGeo, new THREE.MeshBasicMaterial({
            color: 0x63b3ed, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false
        }));
        drillAuraGroup.add(drillConeMesh, drillSolidMesh);
        bodyPivot.add(drillAuraGroup);

        const addPair = (parent, pair, mat, order) => {
            const mL = new THREE.Mesh(pair.L, mat);
            const mR = new THREE.Mesh(pair.R, mat);
            mL.renderOrder = order; mR.renderOrder = order;
            parent.add(mL, mR);
        };

        // 目（開眼＆まばたき）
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

        addPair(closedEyesGroup, g.closedLidPair, closedLidMat, 16);
        addPair(closedEyesGroup, g.closedLashPair, blackEyeMat, 17);

        // 開閉口
        const closedMouthMesh = new THREE.Mesh(g.closedMouthGeo, mouthMat);
        closedMouthMesh.renderOrder = 10;
        bodyPivot.add(closedMouthMesh);

        const openMouthGroup = new THREE.Group();
        openMouthGroup.visible = false;
        const mOpenRim = new THREE.Mesh(g.openRimGeo, openRimMat);
        const mOpenCav = new THREE.Mesh(g.openCavityGeo, openCavMat);
        mOpenRim.renderOrder = 11; mOpenCav.renderOrder = 12;
        openMouthGroup.add(mOpenRim, mOpenCav);
        bodyPivot.add(openMouthGroup);

        // お腹3段赤甲殻
        const mBorder = new THREE.Mesh(g.bellyBorderGeo, borderMat);
        const mCrimson = new THREE.Mesh(g.bellyCrimsonGeo, crimsonMat);
        const mGrooves = new THREE.Mesh(g.bellyGroovesGeo, grooveMat);
        mBorder.renderOrder = 8; mCrimson.renderOrder = 9; mGrooves.renderOrder = 10;
        bodyPivot.add(mBorder, mCrimson, mGrooves);

        // 黒ひし形＆白い爪
        addPair(bodyPivot, g.flankPair, diamondMat, 10);
        addPair(bodyPivot, g.backPair, diamondMat, 10);
        addPair(bodyPivot, g.clawSeamPair, clawSeamMat, 9);
        addPair(bodyPivot, g.clawWhitePair, clawWhiteMat, 10);

        // チーム識別リング（首元）
        const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 18), teamMat);
        scarf.rotation.x = Math.PI / 2;
        scarf.position.y = 0.78;
        bodyPivot.add(scarf);

        // 扇状尻尾プレート8枚（アイアンテール白銀＆ハードローラー青発光対応マテリアル）
        const tailSkinMat = new THREE.MeshStandardMaterial({
            color: 0x9cb870, roughness: 0.65, metalness: 0.02, emissive: 0x000000, emissiveIntensity: 0.0
        });
        const tailGroup = new THREE.Group();
        tailGroup.position.set(0, 0.42, -0.40);
        bodyPivot.add(tailGroup);
        const tailAngles = [20, -20, 58, -58, 96, -96, 136, -136];
        const baseFlare = -THREE.MathUtils.degToRad(52);
        const tailAnimItems = [];
        for (let i = 0; i < tailAngles.length; i++) {
            const holder = new THREE.Group();
            holder.rotation.z = THREE.MathUtils.degToRad(tailAngles[i]);
            const flarePivot = new THREE.Group();
            flarePivot.position.set(0, 0.082, -0.02);
            flarePivot.rotation.x = baseFlare;
            const pMesh = new THREE.Mesh(g.plateGeo, tailSkinMat);
            pMesh.castShadow = true;
            flarePivot.add(pMesh);
            holder.add(flarePivot);
            tailGroup.add(holder);
            tailAnimItems.push({ flarePivot, baseFlare, phase: i * 0.55 });
        }

        // アイアンテール用：巨大発光尻尾エフェクト（センター円錐ブレード＋巨大6枚扇状プレート）
        const giantTailGroup = new THREE.Group();
        giantTailGroup.visible = false;
        const giantCoreMat = new THREE.MeshBasicMaterial({
            color: 0xe8f9ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false
        });
        const giantAuraMat = new THREE.MeshBasicMaterial({
            color: 0x36b6ff, transparent: true, opacity: 0.50, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false
        });
        const gCoreInner = new THREE.Mesh(g.giantTailCoreGeo, giantCoreMat);
        const gCoreOuter = new THREE.Mesh(g.giantTailCoreGeo, giantAuraMat);
        gCoreOuter.scale.set(1.24, 1.24, 1.06);
        giantTailGroup.add(gCoreInner, gCoreOuter);

        const gAngles = [22, -22, 68, -68, 118, -118];
        const gFlare = -THREE.MathUtils.degToRad(33);
        for (let i = 0; i < gAngles.length; i++) {
            const holder = new THREE.Group();
            holder.rotation.z = THREE.MathUtils.degToRad(gAngles[i]);
            const fPivot = new THREE.Group();
            fPivot.position.set(0, 0.06, -0.02);
            fPivot.rotation.x = gFlare;
            const pIn = new THREE.Mesh(g.giantTailPlateGeo, giantCoreMat);
            const pOut = new THREE.Mesh(g.giantTailPlateGeo, giantAuraMat);
            pOut.scale.set(1.16, 1.06, 1.35);
            fPivot.add(pIn, pOut);
            holder.add(fPivot);
            giantTailGroup.add(holder);
        }
        tailGroup.add(giantTailGroup);

        // アイアンテール用：三日月斬撃アーク
        const slashMat = new THREE.MeshBasicMaterial({
            vertexColors: true, transparent: true, opacity: 0.0,
            blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false
        });
        const slashArcMesh = new THREE.Mesh(g.slashArcGeo, slashMat);
        slashArcMesh.visible = false;
        larvRoot.add(slashArcMesh);

        // ハードローラー用：3重青白＆シアンブルー回転オーラリング＆ワイヤーフレーム球
        const rollerAuraGroup = new THREE.Group();
        rollerAuraGroup.visible = false;
        const rOuterMat = new THREE.MeshBasicMaterial({
            color: 0x45c4ff, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false
        });
        const rInnerMat = new THREE.MeshBasicMaterial({
            color: 0xd4f5ff, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false
        });
        const rRing1 = new THREE.Mesh(g.rollerRingGeo, rOuterMat);
        rRing1.rotation.y = Math.PI * 0.5;
        const rRing2 = new THREE.Mesh(g.rollerRingGeo, rInnerMat);
        rRing2.rotation.y = Math.PI * 0.5; rRing2.rotation.x = 0.48; rRing2.scale.setScalar(0.93);
        const rRing3 = new THREE.Mesh(g.rollerRingGeo, rOuterMat);
        rRing3.rotation.y = Math.PI * 0.5; rRing3.rotation.z = -0.42; rRing3.scale.setScalar(0.97);
        const rShell = new THREE.Mesh(g.rollerShellGeo, new THREE.MeshBasicMaterial({
            color: 0x2282ff, wireframe: true, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false
        }));
        rollerAuraGroup.add(rRing1, rRing2, rRing3, rShell);
        spinPivot.add(rollerAuraGroup);

        // 地中潜り時の足元砂盛りクレーター
        const sandMoundGroup = new THREE.Group();
        const sandMound = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.56, 0.18, 14), teamMat);
        sandMound.position.y = 0.09;
        const sandRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 14), teamMat);
        sandRim.rotation.x = Math.PI / 2;
        sandRim.position.y = 0.16;
        sandMoundGroup.add(sandMound, sandRim);
        sandMoundGroup.visible = false;
        wrapper.add(sandMoundGroup);

        leftArmPivot.rotation.set(0.45, 0, -2.18);
        rightArmPivot.rotation.set(0.45, 0, 2.18);

        return {
            wrapper,
            larvRoot,
            actionPivot,
            spinPivot,
            bodyPivot,
            leftArmPivot,
            rightArmPivot,
            smackStone,
            heldRockGroup,
            heldRockCrack,
            drillAuraGroup,
            drillConeMesh,
            openEyesGroup,
            closedEyesGroup,
            closedMouthMesh,
            openMouthGroup,
            tailGroup,
            tailSkinMat,
            giantTailGroup,
            giantCoreMat,
            giantAuraMat,
            slashArcMesh,
            slashMat,
            rollerAuraGroup,
            tailAnimItems,
            sandMoundGroup,
            teamMat,
            outlineMat,
            burrowBlend: 0,
            posePosY: 0,
            posePosZ: 0,
            poseRotX: 0,
            poseRotY: Math.PI,
            diveSpin: 0,
            rollerSpin: 0,
            smackThrowTimer: 0,
            blastThrowTimer: 0,
            blinkTimer: 0,
            nextBlink: 2.5 + Math.random() * 2.5
        };
    }

    const _idQuat = new THREE.Quaternion();
    const _spinQuat = new THREE.Quaternion();

    /**
     * 地中潜り・ドリルライナー（潜伏ジャンプ）・壁登り・各種技モーションの統合更新
     */
    function updateInstance(inst, dt, elapsed, isSubmerged, opts) {
        const isClimbing = !!(opts && opts.isClimbing);
        const onGround = (opts && typeof opts.onGround === 'boolean') ? opts.onGround : true;
        const velY = (opts && typeof opts.velY === 'number') ? opts.velY : 0;
        const horizSpeed = (opts && typeof opts.horizSpeed === 'number') ? opts.horizSpeed : 8.0;
        const weapon = (opts && opts.weapon) ? opts.weapon : 'shooter';
        const isFiringMud = !!(opts && opts.isFiringMud);
        const chargeAmount = (opts && typeof opts.chargeAmount === 'number') ? opts.chargeAmount : 0;
        const blastCooldown = (opts && typeof opts.blastCooldown === 'number') ? opts.blastCooldown : 0;
        const hasBlastInk = (opts && typeof opts.hasBlastInk === 'boolean') ? opts.hasBlastInk : true;
        const isRolling = !!(opts && opts.isRolling);
        const isRollingDry = !!(opts && opts.isRollingDry);
        const rollerSwingProgress = (opts && typeof opts.rollerSwingProgress === 'number') ? opts.rollerSwingProgress : -1;
        const rollerSwingType = (opts && opts.rollerSwingType) ? opts.rollerSwingType : 'horizontal';

        if (inst.smackThrowTimer > 0) inst.smackThrowTimer = Math.max(0, inst.smackThrowTimer - dt);
        if (inst.blastThrowTimer > 0) inst.blastThrowTimer = Math.max(0, inst.blastThrowTimer - dt);

        let targetY = 0;
        let targetZ = 0;
        let targetActionPitch = 0;
        let targetRootYaw = Math.PI;
        let showMound = false;
        let moundRotX = 0;
        let moundPosY = 0;
        let moundPosZ = 0;
        let mouthOpen = false;

        let lArmX = 0.45, lArmY = 0.0, lArmZ = -2.18;
        let rArmX = 0.45, rArmY = 0.0, rArmZ =  2.18;

        let isDrillJumping = false;
        let isHardRolling = false;
        let isIronTailSwinging = false;
        let forceEyesClosed = false;
        let tailGlowMode = 0; // 0: normal, 1: iron(white-cyan), 2: roller(blue)
        let bodyScaleX = 1.0, bodyScaleY = 1.0, bodyScaleZ = 1.0;

        inst.smackStone.visible = false;
        inst.heldRockGroup.visible = false;
        inst.drillAuraGroup.visible = false;
        inst.giantTailGroup.visible = false;
        inst.slashArcMesh.visible = false;
        inst.rollerAuraGroup.visible = false;

        if (isSubmerged) {
            if (isClimbing) {
                // 壁登り中：角を壁から外側（横向き）に倒す
                targetY = 0.48;
                targetZ = -0.92;
                targetActionPitch = -Math.PI * 0.47;
                showMound = true;
                moundRotX = Math.PI * 0.5;
                moundPosY = 0.50;
                moundPosZ = -0.34;
            } else if (!onGround) {
                // 【ドリルライナー】潜伏＋ジャンプ中：
                // 進行方向接線 (Tz = max(4.0, horizSpeed), Ty = velY) に角の軸を完全一致させ、角軸まわりに超高速スピン＋螺旋風圧コーン！
                isDrillJumping = true;
                targetY = 0.16;
                targetZ = 0.08;
                const fwdMag = Math.max(4.5, horizSpeed);
                targetActionPitch = Math.atan2(fwdMag, velY) + HORN_BACK_ANGLE;
                lArmX = 0.15; lArmZ = -2.82;
                rArmX = 0.15; rArmZ =  2.82;
                inst.drillAuraGroup.visible = true;
                inst.drillConeMesh.rotation.y += dt * 38.0;
                showMound = false;
            } else {
                // 通常の地上潜伏：角だけ飛び出す
                targetY = -1.16;
                targetZ = 0;
                targetActionPitch = 0.115;
                showMound = true;
            }
        } else {
            // 地上・通常時の各技モーション（3d (4).html の角度・ポーズを忠実に再現）
            if (weapon === 'shooter' && isFiringMud) {
                // 【マッドショット】どっしり安定した構えで鮮やかな赤い口(#dc1c38)をガバッと開けっぱなし！
                targetY = -0.025;
                targetActionPitch = 0.05;
                lArmX = 0.55; lArmZ = -1.78;
                rArmX = 0.55; rArmZ =  1.78;
                mouthOpen = true;
            } else if (weapon === 'charger') {
                // 【うちおとす】右投げワインドアップ＆スロー＆フォロースルー
                if (chargeAmount > 0.02) {
                    const ease = 1.0 - Math.pow(1.0 - clamp(chargeAmount, 0, 1), 2.2);
                    targetRootYaw = Math.PI - 0.58 * ease; // 右肩(X<0)を後方へ引く
                    targetActionPitch = -0.15 * ease;
                    rArmX = lerp(0.45, -0.78, ease);
                    rArmY = lerp(0.0, -0.25, ease);
                    rArmZ = lerp(2.18, 0.42, ease);
                    lArmX = lerp(0.45, 1.32, ease);
                    lArmY = lerp(0.0, -0.18, ease);
                    lArmZ = lerp(-2.18, -1.25, ease);
                    inst.smackStone.visible = true;
                    inst.smackStone.rotation.y += dt * 10.0;
                } else if (inst.smackThrowTimer > 0) {
                    const p = 1.0 - (inst.smackThrowTimer / 0.45);
                    if (p < 0.72) {
                        targetRootYaw = Math.PI + 0.52;
                        targetActionPitch = 0.26;
                        rArmX = 1.55; rArmY = 0.22; rArmZ = 1.68;
                        lArmX = 0.20; lArmZ = -2.28;
                        mouthOpen = p < 0.35;
                    } else {
                        const r = (p - 0.72) / 0.28;
                        targetRootYaw = Math.PI + lerp(0.52, 0, r);
                        targetActionPitch = lerp(0.26, 0, r);
                        rArmX = lerp(1.55, 0.45, r); rArmY = lerp(0.22, 0, r); rArmZ = lerp(1.68, 2.18, r);
                        lArmX = lerp(0.20, 0.45, r); lArmZ = lerp(-2.28, -2.18, r);
                    }
                }
            } else if (weapon === 'blaster') {
                // 【ロックブラスト】頭上に特大岩を両手保持 → 両腕を前方水平に突き出して投擲！
                if (inst.blastThrowTimer > 0) {
                    const p = 1.0 - (inst.blastThrowTimer / 0.44);
                    if (p < 0.65) {
                        const pushP = clamp(p / 0.32, 0, 1);
                        targetActionPitch = lerp(-0.14, 0.24, pushP);
                        lArmX = lerp(0.18, 1.48, pushP); lArmY = -0.10 * pushP; lArmZ = lerp(-0.36, -1.45, pushP);
                        rArmX = lerp(0.18, 1.48, pushP); rArmY =  0.10 * pushP; rArmZ = lerp( 0.36,  1.45, pushP);
                        mouthOpen = p < 0.48;
                    } else {
                        const r = (p - 0.65) / 0.35;
                        targetActionPitch = lerp(0.24, -0.08, r);
                        lArmX = lerp(1.48, 0.18, r); lArmY = lerp(-0.10, 0.15, r); lArmZ = lerp(-1.45, -0.36, r);
                        rArmX = lerp(1.48, 0.18, r); rArmY = lerp( 0.10,-0.15, r); rArmZ = lerp( 1.45,  0.36, r);
                    }
                } else if (hasBlastInk) {
                    // 頭上に特大ゴツゴツ岩を両手で掲げた構え（赤熱マグマ亀裂が脈動）
                    targetActionPitch = -0.08;
                    lArmX = 0.18; lArmY =  0.15; lArmZ = -0.36;
                    rArmX = 0.18; rArmY = -0.15; rArmZ =  0.36;
                    const showRock = (blastCooldown <= 0.15);
                    inst.heldRockGroup.visible = showRock;
                    if (showRock) {
                        inst.heldRockGroup.position.set(
                            (Math.random() - 0.5) * 0.012,
                            1.66 + Math.sin(elapsed * 5.0) * 0.02,
                            0.24
                        );
                        inst.heldRockCrack.material.opacity = 0.78 + 0.22 * Math.sin(elapsed * 12.0);
                    }
                } else {
                    // インク不足時は岩を表示せず、通常の待機ポーズにする
                    inst.heldRockGroup.visible = false;
                }
            } else if (weapon === 'roller') {
                // 【アイアンテール（立ち＝横振り / ジャンプ＝縦振り） ＆ ハードローラー（長押し転がり）】
                if (rollerSwingProgress >= 0 && rollerSwingProgress <= 1.0) {
                    isIronTailSwinging = true;
                    tailGlowMode = 1;
                    const p = rollerSwingProgress;
                    // 前転1回転で巨大アイアンテールを振り下ろす！
                    targetActionPitch = p * Math.PI * 2.0;
                    if (rollerSwingType === 'vertical') {
                        // アイアンテール（ジャンプ）：空中で巨大発光尻尾＆縦スラッシュアーク
                        inst.giantTailGroup.visible = true;
                        inst.giantTailGroup.scale.set(1.08, 1.08, 1.12);
                        inst.giantCoreMat.opacity = 0.90;
                        inst.giantAuraMat.opacity = 0.55;
                        if (p > 0.18 && p < 0.85) {
                            const su = (p - 0.18) / 0.67;
                            inst.slashArcMesh.visible = true;
                            inst.slashArcMesh.position.set(0, 0.95, 0.18);
                            inst.slashArcMesh.rotation.set(0.25 + su * 1.25, 0, Math.PI * 0.5);
                            inst.slashArcMesh.scale.setScalar(1.08 + su * 0.18);
                            inst.slashMat.opacity = Math.sin(su * Math.PI) * 0.92;
                        }
                    } else {
                        // アイアンテール（立ち）：地上前転スラム＆巨大発光尻尾＆三日月アーク
                        targetY = Math.sin(p * Math.PI) * 0.30;
                        inst.giantTailGroup.visible = true;
                        inst.giantTailGroup.scale.set(1.06, 1.06, 1.08);
                        inst.giantCoreMat.opacity = 0.90;
                        inst.giantAuraMat.opacity = 0.55;
                        if (p > 0.22 && p < 0.85) {
                            const su = (p - 0.22) / 0.63;
                            inst.slashArcMesh.visible = true;
                            inst.slashArcMesh.position.set(0, 0.58, 0.22);
                            inst.slashArcMesh.rotation.set(0.42 + su * 1.22, 0, Math.PI * 0.5);
                            inst.slashArcMesh.scale.setScalar(1.05 + su * 0.20);
                            inst.slashMat.opacity = Math.sin(su * Math.PI) * 0.92;
                        }
                    }
                    lArmX = 0.25; lArmZ = -2.65;
                    rArmX = 0.25; rArmZ =  2.65;
                } else if (isRolling) {
                    // 【ハードローラー】丸まってローリング（インク切れ時はオーラ消滅＆低速回転）
                    isHardRolling = true;
                    tailGlowMode = isRollingDry ? 0 : 2;
                    forceEyesClosed = true;
                    targetY = -0.14;
                    bodyScaleX = 0.94;
                    bodyScaleY = 0.76;
                    bodyScaleZ = 0.94;
                    lArmX = 0.15; lArmZ = -2.85;
                    rArmX = 0.15; rArmZ =  2.85;
                    inst.rollerAuraGroup.visible = !isRollingDry;
                    const spinRate = isRollingDry ? Math.max(3.5, horizSpeed * 2.4) : Math.max(11.0, horizSpeed * 3.6);
                    inst.rollerSpin = (inst.rollerSpin + dt * spinRate) % (Math.PI * 2);
                    targetActionPitch = inst.rollerSpin;
                }
            }
        }

        const lerpRate = Math.min(1.0, dt * 18.0);
        inst.posePosY += (targetY - inst.posePosY) * lerpRate;
        inst.posePosZ += (targetZ - inst.posePosZ) * lerpRate;
        if (isIronTailSwinging || isHardRolling) {
            inst.poseRotX = targetActionPitch;
        } else {
            // 回転終了時に最短角度で0へ戻す（蓄積角による高速逆回転バグを完全防止）
            inst.rollerSpin = 0;
            let diffX = targetActionPitch - inst.poseRotX;
            while (diffX > Math.PI) diffX -= Math.PI * 2;
            while (diffX < -Math.PI) diffX += Math.PI * 2;
            inst.poseRotX += diffX * lerpRate;
        }
        inst.poseRotY += (targetRootYaw - inst.poseRotY) * lerpRate;

        inst.larvRoot.position.set(0, inst.posePosY, inst.posePosZ);
        inst.larvRoot.rotation.y = inst.poseRotY;
        inst.actionPivot.rotation.x = inst.poseRotX;

        inst.leftArmPivot.rotation.x  += (lArmX - inst.leftArmPivot.rotation.x) * lerpRate;
        inst.leftArmPivot.rotation.y  += (lArmY - inst.leftArmPivot.rotation.y) * lerpRate;
        inst.leftArmPivot.rotation.z  += (lArmZ - inst.leftArmPivot.rotation.z) * lerpRate;
        inst.rightArmPivot.rotation.x += (rArmX - inst.rightArmPivot.rotation.x) * lerpRate;
        inst.rightArmPivot.rotation.y += (rArmY - inst.rightArmPivot.rotation.y) * lerpRate;
        inst.rightArmPivot.rotation.z += (rArmZ - inst.rightArmPivot.rotation.z) * lerpRate;

        // ドリルライナー時の角軸高速スピン
        if (isDrillJumping) {
            inst.diveSpin += dt * 32.0;
            _spinQuat.setFromAxisAngle(HORN_LOCAL_AXIS, inst.diveSpin);
            inst.spinPivot.quaternion.copy(_spinQuat);
        } else {
            inst.diveSpin = 0;
            inst.spinPivot.quaternion.slerp(_idQuat, Math.min(1.0, dt * 18.0));
        }

        inst.closedMouthMesh.visible = !mouthOpen;
        inst.openMouthGroup.visible = mouthOpen;

        const targetB = showMound ? 1.0 : 0.0;
        inst.burrowBlend += (targetB - inst.burrowBlend) * Math.min(1.0, dt * 16.0);
        const b = inst.burrowBlend;
        inst.sandMoundGroup.visible = b > 0.08;
        inst.sandMoundGroup.position.set(0, moundPosY, moundPosZ);
        inst.sandMoundGroup.rotation.x = moundRotX;
        const ms = 0.65 + 0.35 * b;
        inst.sandMoundGroup.scale.set(ms, Math.max(0.05, b), ms);

        // 尻尾マテリアル更新（通常 / アイアンテール白銀発光 / ハードローラー青発光）
        if (tailGlowMode === 1) {
            inst.tailSkinMat.color.setHex(0xeef7ff);
            inst.tailSkinMat.emissive.setHex(0x4eb8ff);
            inst.tailSkinMat.emissiveIntensity = 0.65;
            inst.tailSkinMat.metalness = 0.90;
            inst.tailSkinMat.roughness = 0.12;
            inst.tailGroup.scale.set(1.12, 1.12, 1.24);
        } else if (tailGlowMode === 2) {
            inst.tailSkinMat.color.setHex(0x4ab4ff);
            inst.tailSkinMat.emissive.setHex(0x1678ff);
            inst.tailSkinMat.emissiveIntensity = 0.78;
            inst.tailSkinMat.metalness = 0.85;
            inst.tailSkinMat.roughness = 0.15;
            inst.tailGroup.scale.set(0.90, 0.90, 0.90);
        } else {
            inst.tailSkinMat.color.setHex(0x9cb870);
            inst.tailSkinMat.emissive.setHex(0x000000);
            inst.tailSkinMat.emissiveIntensity = 0.0;
            inst.tailSkinMat.metalness = 0.02;
            inst.tailSkinMat.roughness = 0.65;
            inst.tailGroup.scale.set(1.0, 1.0, 1.0);
        }

        // 呼吸＆ハードローラー丸まりスケール＆尻尾揺れ
        const breath = isHardRolling ? 0 : Math.sin(elapsed * 2.6) * 0.012;
        inst.bodyPivot.scale.set(
            bodyScaleX * (1.0 - breath * 0.3),
            bodyScaleY * (1.0 + breath),
            bodyScaleZ * (1.0 - breath * 0.3)
        );
        for (let i = 0; i < inst.tailAnimItems.length; i++) {
            const item = inst.tailAnimItems[i];
            item.flarePivot.rotation.x = item.baseFlare + (isHardRolling ? 0.58 : Math.sin(elapsed * 2.6 + item.phase) * 0.035);
        }

        // まばたき＆ハードローラー中の目閉じ
        if (forceEyesClosed) {
            inst.openEyesGroup.visible = false;
            inst.closedEyesGroup.visible = true;
        } else {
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
    }

    global.LarvitarModel = {
        initCache,
        createInstance,
        updateInstance,
        createHugeRockGeometry
    };
})(window);
