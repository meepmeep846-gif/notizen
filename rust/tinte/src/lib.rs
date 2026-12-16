//! Rechenkern der Notizen-App, kompiliert zu WebAssembly.
//! Die App ruft diese Funktionen aus JavaScript auf; faellt das Laden aus,
//! rechnet sie mit derselben Logik in JavaScript weiter.
//!
//! Punkte liegen immer flach als [x, y, druck, x, y, druck, ...] (f32).

use std::alloc::{alloc as sys_alloc, dealloc, Layout};

// ---------- Speicher fuer JavaScript ----------

#[no_mangle]
pub extern "C" fn mem_alloc(bytes: usize) -> *mut u8 {
    let layout = Layout::from_size_align(bytes.max(4), 8).unwrap();
    unsafe { sys_alloc(layout) }
}

#[no_mangle]
pub extern "C" fn mem_free(ptr: *mut u8, bytes: usize) {
    if ptr.is_null() { return; }
    let layout = Layout::from_size_align(bytes.max(4), 8).unwrap();
    unsafe { dealloc(ptr, layout) }
}

unsafe fn slice<'a>(p: *const f32, n: usize) -> &'a [f32] { if n == 0 { &[] } else { std::slice::from_raw_parts(p, n) } }
unsafe fn slice_mut<'a>(p: *mut f32, n: usize) -> &'a mut [f32] { if n == 0 { &mut [] } else { std::slice::from_raw_parts_mut(p, n) } }

// ---------- Strich-Umriss ----------

/// Druck -> Radius (gleiche Kurve wie in der App).
#[inline]
fn radius_at(size: f32, p: f32, pressure: bool) -> f32 {
    if !pressure { return size * 0.42; }
    let q = (p.max(0.0) / 0.6).min(1.0);
    size / 2.0 * (0.45 + 0.6 * q.powf(0.75))
}

/// Berechnet den Umriss eines Stift-Strichs.
/// out braucht Platz fuer 4*n + 6 Werte. Rueckgabe: 1 = Punkt (out = cx, cy, r),
/// 2 = Umriss (out = linke Kante 2n, rechte Kante 2n, Kappen 6).
#[no_mangle]
pub unsafe extern "C" fn outline(pts: *const f32, n: usize, size: f32, pressure: u32, out: *mut f32) -> u32 {
    let p = slice(pts, n * 3);
    let o = slice_mut(out, n * 4 + 6);
    let pr_on = pressure != 0;
    if n == 0 { return 0; }
    let (mut a, mut b, mut c, mut d, mut mp) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN, 0.0f32);
    for i in 0..n {
        let (x, y) = (p[i * 3], p[i * 3 + 1]);
        a = a.min(x); c = c.max(x); b = b.min(y); d = d.max(y); mp = mp.max(p[i * 3 + 2]);
    }
    let ext = (c - a).max(d - b);
    if n == 1 || ext < size * 0.7 {
        o[0] = (a + c) / 2.0; o[1] = (b + d) / 2.0; o[2] = radius_at(size, mp, pr_on).max(size * 0.55);
        return 1;
    }
    let short = ext < size * 2.5; // kurze Striche (Komma, Bindestrich) nicht duenn auslaufen lassen
    let press = |i: usize| if short { p[i * 3 + 2].max(mp * 0.85) } else { p[i * 3 + 2] };
    let (l, rest) = o.split_at_mut(n * 2);
    let (r, caps) = rest.split_at_mut(n * 2);
    let mut prev = radius_at(size, press(0), pr_on);
    for i in 0..n {
        let (x, y) = (p[i * 3], p[i * 3 + 1]);
        let ia = if i > 0 { i - 1 } else { 0 };
        let ib = if i < n - 1 { i + 1 } else { n - 1 };
        let (mut dx, mut dy) = (p[ib * 3] - p[ia * 3], p[ib * 3 + 1] - p[ia * 3 + 1]);
        let dd = (dx * dx + dy * dy).sqrt();
        let dd = if dd > 0.0 { dd } else { 1.0 };
        dx /= dd; dy /= dd;
        let mut rr = radius_at(size, press(i), pr_on);
        rr = prev + (rr - prev) * 0.5; prev = rr;
        l[i * 2] = x - dy * rr; l[i * 2 + 1] = y + dx * rr;
        r[i * 2] = x + dy * rr; r[i * 2 + 1] = y - dx * rr;
    }
    caps[0] = p[0]; caps[1] = p[1]; caps[2] = radius_at(size, press(0), pr_on) * 0.98;
    caps[3] = p[(n - 1) * 3]; caps[4] = p[(n - 1) * 3 + 1]; caps[5] = prev * 0.98;
    2
}

// ---------- Radierer ----------

/// Beruehrt der Radierer (Kreis x, y, rr) den Strich? seg != 0 prueft auch die Strecken zwischen den Punkten.
#[no_mangle]
pub unsafe extern "C" fn erase_hit(pts: *const f32, n: usize, x: f32, y: f32, rr: f32, seg: u32) -> u32 {
    let p = slice(pts, n * 3);
    let r2 = rr * rr;
    for i in 0..n {
        let (dx, dy) = (p[i * 3] - x, p[i * 3 + 1] - y);
        if dx * dx + dy * dy < r2 { return 1; }
    }
    if seg != 0 {
        for i in 1..n {
            let (ax, ay) = (p[i * 3 - 3], p[i * 3 - 2]);
            let (dx, dy) = (p[i * 3] - ax, p[i * 3 + 1] - ay);
            let ll = { let v = dx * dx + dy * dy; if v > 0.0 { v } else { 1.0 } };
            let t = (((x - ax) * dx + (y - ay) * dy) / ll).clamp(0.0, 1.0);
            let (qx, qy) = (ax + t * dx - x, ay + t * dy - y);
            if qx * qx + qy * qy < r2 { return 1; }
        }
    }
    0
}

static mut SPLIT_PTS: Vec<f32> = Vec::new();
static mut SPLIT_RUNS: Vec<u32> = Vec::new();

/// Genauer Radierer: Strich verdichten, Teile im Kreis entfernen. Rueckgabe = Zahl der Reststuecke.
/// Danach liefern split_pts/split_pts_len und split_runs (Punktzahl je Stueck) das Ergebnis.
#[no_mangle]
pub unsafe extern "C" fn split(pts: *const f32, n: usize, x: f32, y: f32, rr: f32) -> usize {
    let p = slice(pts, n * 3);
    let out = &mut *std::ptr::addr_of_mut!(SPLIT_PTS);
    let runs = &mut *std::ptr::addr_of_mut!(SPLIT_RUNS);
    out.clear(); runs.clear();
    let r2 = rr * rr;
    let mut run = 0u32;
    let mut push = |px: f32, py: f32, pp: f32, out: &mut Vec<f32>, runs: &mut Vec<u32>| {
        let (dx, dy) = (px - x, py - y);
        if dx * dx + dy * dy < r2 {
            if run >= 2 { runs.push(run); } else { let k = out.len() - run as usize * 3; out.truncate(k); }
            run = 0;
        } else { out.extend_from_slice(&[px, py, pp]); run += 1; }
    };
    for i in 0..n {
        let (x1, y1, p1) = (p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
        if i > 0 {
            let (x0, y0, p0) = (p[i * 3 - 3], p[i * 3 - 2], p[i * 3 - 1]);
            let k = (((x1 - x0).powi(2) + (y1 - y0).powi(2)).sqrt() / 1.5).ceil() as usize;
            for j in 1..k { let t = j as f32 / k as f32; push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, p0 + (p1 - p0) * t, out, runs); }
        }
        push(x1, y1, p1, out, runs);
    }
    if run >= 2 { runs.push(run); } else { let k = out.len() - run as usize * 3; out.truncate(k); }
    runs.len()
}
#[no_mangle] pub unsafe extern "C" fn split_pts() -> *const f32 { (*std::ptr::addr_of!(SPLIT_PTS)).as_ptr() }
#[no_mangle] pub unsafe extern "C" fn split_pts_len() -> usize { (*std::ptr::addr_of!(SPLIT_PTS)).len() }
#[no_mangle] pub unsafe extern "C" fn split_runs() -> *const u32 { (*std::ptr::addr_of!(SPLIT_RUNS)).as_ptr() }

// ---------- Lasso ----------

#[inline]
fn in_poly(x: f32, y: f32, poly: &[f32]) -> bool {
    let m = poly.len();
    let mut c = false;
    let mut j = m - 2;
    let mut i = 0;
    while i < m {
        let (xi, yi, xj, yj) = (poly[i], poly[i + 1], poly[j], poly[j + 1]);
        if (yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi { c = !c; }
        j = i; i += 2;
    }
    c
}

/// Wie viele (jeder step-te) Punkte eines Strichs liegen im Lasso? (Ergebnis * 65536 + Gesamtzahl)
#[no_mangle]
pub unsafe extern "C" fn lasso_count(pts: *const f32, n: usize, step: usize, poly: *const f32, np: usize) -> u32 {
    let p = slice(pts, n * 3);
    let q = slice(poly, np * 2);
    if np < 3 { return 0; }
    let (mut inside, mut tot) = (0u32, 0u32);
    let mut k = 0;
    while k < n * 3 { tot += 1; if in_poly(p[k], p[k + 1], q) { inside += 1; } k += step.max(1) * 3; }
    (inside << 16) | tot.min(65535)
}

// ---------- Kueken-Gelaende ----------

/// Alpha-Kanal eines RGBA-Bilds zu 0/1-Maske (Tinte ja/nein).
#[no_mangle]
pub unsafe extern "C" fn mask_from_rgba(rgba: *const u8, cells: usize, out: *mut u8) {
    let s = std::slice::from_raw_parts(rgba, cells * 4);
    let o = std::slice::from_raw_parts_mut(out, cells);
    for i in 0..cells { o[i] = (s[i * 4 + 3] > 50) as u8; }
}

// ---------- Kueken-Raum (3D, Draufsicht auf den Boden) ----------

/// Ein Schritt fuer alle Kueken im Raum: zum Ziel steuern (anfahren, abbremsen),
/// einander ausweichen, um Moebel herumlaufen, nicht durch Waende.
/// Je Kueken 8 Werte: x, z, vx, vz, zielx, zielz, radius, tempo (tempo 0 = steht still / sitzt auf Moebel).
/// Je Hindernis 4 Werte: x0, z0, x1, z1 (Kasten auf dem Boden). Raum: x in [-w/2, w/2], z in [-d/2, d/2].
#[no_mangle]
pub unsafe extern "C" fn room_step(st: *mut f32, n: usize, obs: *const f32, m: usize, w: f32, d: f32, dt: f32) {
    let s = slice_mut(st, n * 8);
    let o = slice(obs, m * 4);
    let (hw, hd) = (w * 0.5, d * 0.5);
    for i in 0..n {
        let b = i * 8;
        let (x, z, mut vx, mut vz, tx, tz, r, sp) = (s[b], s[b + 1], s[b + 2], s[b + 3], s[b + 4], s[b + 5], s[b + 6], s[b + 7]);
        if sp <= 0.0 { s[b + 2] = 0.0; s[b + 3] = 0.0; continue; }
        let (dx, dz) = (tx - x, tz - z);
        let dist = (dx * dx + dz * dz).sqrt();
        let des = sp * (dist / (r * 3.0)).min(1.0);
        let (mut ax, mut az) = if dist > 1e-4 { (dx / dist * des - vx, dz / dist * des - vz) } else { (-vx, -vz) };
        let side = 1.0f32;
        for j in 0..n {
            if j == i { continue; }
            let (ox, oz) = (x - s[j * 8], z - s[j * 8 + 1]);
            let od = (ox * ox + oz * oz).sqrt();
            let r0 = (r + s[j * 8 + 6]) * 1.6;
            if od > 1e-4 && od < r0 {
                let k = (1.0 - od / r0) * sp.max(0.3) * 2.4;
                ax += ox / od * k - oz / od * k * 0.35;
                az += oz / od * k + ox / od * k * 0.35;
            }
        }
        for k in 0..m {
            let (x0, z0, x1, z1) = (o[k * 4], o[k * 4 + 1], o[k * 4 + 2], o[k * 4 + 3]);
            let (qx, qz) = (x.clamp(x0, x1), z.clamp(z0, z1));
            let (px, pz) = (x - qx, z - qz);
            let pd = (px * px + pz * pz).sqrt();
            let reach = r * 2.2;
            if pd > 1e-4 && pd < reach {
                let f = (1.0 - pd / reach) * sp.max(0.3) * 3.0;
                // wegdruecken und seitlich vorbeilenken (Richtung, die naeher am Ziel liegt)
                let (nx, nz) = (px / pd, pz / pd);
                let (t1x, t1z) = (-nz, nx);
                let (cx, cz) = ((x0 + x1) * 0.5, (z0 + z1) * 0.5);   // um die Seite herum, auf der das Kueken schon ist
                let turn = if t1x * (x - cx) + t1z * (z - cz) >= 0.0 { 1.0 } else { -1.0 } * side;
                ax += nx * f + t1x * f * 0.8 * turn;
                az += nz * f + t1z * f * 0.8 * turn;
            }
        }
        let resp = (5.0 * dt).min(1.0);
        vx += ax * resp; vz += az * resp;
        let mut nx = x + vx * dt;
        let mut nz = z + vz * dt;
        for k in 0..m {                                   // nie in Moebel hinein
            let (x0, z0, x1, z1) = (o[k * 4] - r, o[k * 4 + 1] - r, o[k * 4 + 2] + r, o[k * 4 + 3] + r);
            if nx > x0 && nx < x1 && nz > z0 && nz < z1 {
                let (pl, pr, pt, pb) = (nx - x0, x1 - nx, nz - z0, z1 - nz);
                let mn = pl.min(pr).min(pt).min(pb);
                if mn == pl { nx = x0; vx = vx.min(0.0); } else if mn == pr { nx = x1; vx = vx.max(0.0); }
                else if mn == pt { nz = z0; vz = vz.min(0.0); } else { nz = z1; vz = vz.max(0.0); }
            }
        }
        if nx < -hw + r { nx = -hw + r; vx = vx.max(0.0); } else if nx > hw - r { nx = hw - r; vx = vx.min(0.0); }
        if nz < -hd + r { nz = -hd + r; vz = vz.max(0.0); } else if nz > hd - r { nz = hd - r; vz = vz.min(0.0); }
        s[b] = nx; s[b + 1] = nz; s[b + 2] = vx; s[b + 3] = vz;
    }
    for i in 0..n {                                       // Ueberlappung aufloesen
        for j in (i + 1)..n {
            if s[i * 8 + 7] <= 0.0 && s[j * 8 + 7] <= 0.0 { continue; }
            let (ox, oz) = (s[j * 8] - s[i * 8], s[j * 8 + 1] - s[i * 8 + 1]);
            let od = (ox * ox + oz * oz).sqrt();
            let rr = s[i * 8 + 6] + s[j * 8 + 6];
            if od > 1e-4 && od < rr {
                let p = (rr - od) * 0.5;
                let (fi, fj): (f32, f32) = (if s[i * 8 + 7] > 0.0 { 1.0 } else { 0.0 }, if s[j * 8 + 7] > 0.0 { 1.0 } else { 0.0 });
                let t = (fi + fj).max(1.0);
                s[i * 8] -= ox / od * p * 2.0 * fi / t; s[i * 8 + 1] -= oz / od * p * 2.0 * fi / t;
                s[j * 8] += ox / od * p * 2.0 * fj / t; s[j * 8 + 1] += oz / od * p * 2.0 * fj / t;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dot_and_outline() {
        let mut out = vec![0f32; 4 * 3 + 6];
        let pts = [10.0f32, 10.0, 0.5];
        assert_eq!(unsafe { outline(pts.as_ptr(), 1, 4.0, 1, out.as_mut_ptr()) }, 1);
        assert!(out[2] >= 2.2 - 1e-5);
        let line = [0.0f32, 0.0, 0.5, 10.0, 0.0, 0.5, 20.0, 0.0, 0.5];
        assert_eq!(unsafe { outline(line.as_ptr(), 3, 2.2, 1, out.as_mut_ptr()) }, 2);
        assert!(out[1] > 0.0 && out[7] < 0.0); // linke Kante unten, rechte oben
    }
    #[test]
    fn eraser_split() {
        let line: Vec<f32> = (0..=20).flat_map(|i| [i as f32 * 5.0, 0.0, 0.5]).collect();
        let n = line.len() / 3;
        assert_eq!(unsafe { erase_hit(line.as_ptr(), n, 50.0, 3.0, 4.0, 1) }, 1);
        assert_eq!(unsafe { split(line.as_ptr(), n, 50.0, 0.0, 6.0) }, 2);
    }
    #[test]
    fn room_walks_around_box() {
        // Kueken links vom Kasten, Ziel rechts: muss ankommen, ohne in den Kasten zu geraten
        let mut st = [-1.5f32, 0.0, 0.0, 0.0, 1.5, 0.05, 0.15, 0.8];
        let obs = [-0.4f32, -0.3, 0.4, 0.3];
        for _ in 0..1200 {
            unsafe { room_step(st.as_mut_ptr(), 1, obs.as_ptr(), 1, 5.0, 4.0, 1.0 / 60.0) };
            let (x, z) = (st[0], st[1]);
            assert!(!(x > -0.4 - 0.149 && x < 0.4 + 0.149 && z > -0.3 - 0.149 && z < 0.3 + 0.149), "im Kasten bei {x},{z}");
        }
        assert!((st[0] - 1.5).abs() < 0.1 && (st[1] - 0.05).abs() < 0.1, "nicht angekommen: {},{}", st[0], st[1]);
    }
    #[test]
    fn lasso() {
        let poly = [0.0f32, 0.0, 10.0, 0.0, 10.0, 10.0, 0.0, 10.0];
        let pts = [5.0f32, 5.0, 0.5, 20.0, 20.0, 0.5];
        let r = unsafe { lasso_count(pts.as_ptr(), 2, 1, poly.as_ptr(), 4) };
        assert_eq!((r >> 16, r & 0xffff), (1, 2));
    }
}
