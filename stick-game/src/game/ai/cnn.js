// A small convolutional neural network written from scratch (no dependencies)
// so it runs identically in the browser (inference) and in Node (training).
//
// Architecture (input 1x32x32):
//   conv3x3(12) + ReLU -> maxpool2   -> 12x16x16
//   conv3x3(24) + ReLU -> maxpool2   -> 24x8x8
//   conv3x3(32) + ReLU -> maxpool2   -> 32x4x4  (= 512)
//   dense(64)   + ReLU               -> "embedding" (used for similarity)
//   dense(classes) -> softmax

class Conv
{
    constructor (inC, outC, size)
    {
        this.inC = inC; this.outC = outC; this.size = size;
        this.w = new Float32Array(outC * inC * 9);
        this.b = new Float32Array(outC);
        this.gw = new Float32Array(this.w.length);
        this.gb = new Float32Array(outC);
    }

    init (rng)
    {
        const std = Math.sqrt(2 / (this.inC * 9));
        for (let i = 0; i < this.w.length; i++) this.w[i] = gauss(rng) * std;
    }

    // input: inC*S*S, returns outC*S*S (ReLU applied)
    forward (input)
    {
        const { inC, outC, size: S } = this;
        const out = new Float32Array(outC * S * S);
        for (let oc = 0; oc < outC; oc++)
        {
            const o = oc * S * S;
            out.fill(this.b[oc], o, o + S * S);
            for (let ic = 0; ic < inC; ic++)
            {
                const ib = ic * S * S;
                const wb = (oc * inC + ic) * 9;
                for (let ky = 0; ky < 3; ky++)
                {
                    const dy = ky - 1;
                    const y0 = Math.max(0, -dy), y1 = Math.min(S, S - dy);
                    for (let kx = 0; kx < 3; kx++)
                    {
                        const wv = this.w[wb + ky * 3 + kx];
                        if (wv === 0) continue;
                        const dx = kx - 1;
                        const x0 = Math.max(0, -dx), x1 = Math.min(S, S - dx);
                        for (let y = y0; y < y1; y++)
                        {
                            const orow = o + y * S, irow = ib + (y + dy) * S + dx;
                            for (let x = x0; x < x1; x++) out[orow + x] += wv * input[irow + x];
                        }
                    }
                }
            }
        }
        for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0;
        return out;
    }

    // dOut is w.r.t. the post-ReLU output; returns dInput
    backward (input, output, dOut, needInput = true)
    {
        const { inC, outC, size: S } = this;
        const dIn = needInput ? new Float32Array(inC * S * S) : null;
        for (let i = 0; i < dOut.length; i++) if (output[i] <= 0) dOut[i] = 0;
        for (let oc = 0; oc < outC; oc++)
        {
            const o = oc * S * S;
            let sb = 0;
            for (let i = 0; i < S * S; i++) sb += dOut[o + i];
            this.gb[oc] += sb;
            for (let ic = 0; ic < inC; ic++)
            {
                const ib = ic * S * S;
                const wb = (oc * inC + ic) * 9;
                for (let ky = 0; ky < 3; ky++)
                {
                    const dy = ky - 1;
                    const y0 = Math.max(0, -dy), y1 = Math.min(S, S - dy);
                    for (let kx = 0; kx < 3; kx++)
                    {
                        const dx = kx - 1;
                        const x0 = Math.max(0, -dx), x1 = Math.min(S, S - dx);
                        const wv = this.w[wb + ky * 3 + kx];
                        let g = 0;
                        for (let y = y0; y < y1; y++)
                        {
                            const orow = o + y * S, irow = ib + (y + dy) * S + dx;
                            for (let x = x0; x < x1; x++)
                            {
                                const d = dOut[orow + x];
                                if (d === 0) continue;
                                g += d * input[irow + x];
                                if (dIn) dIn[irow + x] += d * wv;
                            }
                        }
                        this.gw[wb + ky * 3 + kx] += g;
                    }
                }
            }
        }
        return dIn;
    }
}

class Pool
{
    constructor (C, S) { this.C = C; this.S = S; }

    forward (input)
    {
        const { C, S } = this, H = S >> 1;
        const out = new Float32Array(C * H * H);
        const arg = new Int32Array(C * H * H);
        for (let c = 0; c < C; c++)
        {
            for (let y = 0; y < H; y++)
            {
                for (let x = 0; x < H; x++)
                {
                    const i0 = c * S * S + (2 * y) * S + 2 * x;
                    let best = i0, bv = input[i0];
                    const cand = [i0 + 1, i0 + S, i0 + S + 1];
                    for (const i of cand) if (input[i] > bv) { bv = input[i]; best = i; }
                    const o = c * H * H + y * H + x;
                    out[o] = bv; arg[o] = best;
                }
            }
        }
        return { out, arg };
    }

    backward (dOut, arg)
    {
        const dIn = new Float32Array(this.C * this.S * this.S);
        for (let i = 0; i < dOut.length; i++) dIn[arg[i]] += dOut[i];
        return dIn;
    }
}

class Dense
{
    constructor (inN, outN, relu)
    {
        this.inN = inN; this.outN = outN; this.relu = relu;
        this.w = new Float32Array(inN * outN);
        this.b = new Float32Array(outN);
        this.gw = new Float32Array(this.w.length);
        this.gb = new Float32Array(outN);
    }

    init (rng)
    {
        const std = Math.sqrt(2 / this.inN);
        for (let i = 0; i < this.w.length; i++) this.w[i] = gauss(rng) * std;
    }

    forward (input)
    {
        const out = new Float32Array(this.outN);
        for (let o = 0; o < this.outN; o++)
        {
            let s = this.b[o];
            const wb = o * this.inN;
            for (let i = 0; i < this.inN; i++) s += this.w[wb + i] * input[i];
            out[o] = this.relu && s < 0 ? 0 : s;
        }
        return out;
    }

    backward (input, output, dOut)
    {
        const dIn = new Float32Array(this.inN);
        for (let o = 0; o < this.outN; o++)
        {
            let d = dOut[o];
            if (this.relu && output[o] <= 0) d = 0;
            if (d === 0) continue;
            this.gb[o] += d;
            const wb = o * this.inN;
            for (let i = 0; i < this.inN; i++)
            {
                this.gw[wb + i] += d * input[i];
                dIn[i] += d * this.w[wb + i];
            }
        }
        return dIn;
    }
}

function gauss (rng)
{
    const u = Math.max(1e-9, rng()), v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function softmax (z)
{
    let m = -Infinity;
    for (const v of z) if (v > m) m = v;
    const e = z.map(v => Math.exp(v - m));
    const s = e.reduce((a, b) => a + b, 0);
    return e.map(v => v / s);
}

export class CNN
{
    constructor (classes, size = 32)
    {
        this.classes = classes;
        this.size = size;
        this.c1 = new Conv(1, 12, size);   this.p1 = new Pool(12, size);
        this.c2 = new Conv(12, 24, size / 2); this.p2 = new Pool(24, size / 2);
        this.c3 = new Conv(24, 32, size / 4); this.p3 = new Pool(32, size / 4);
        const flat = 32 * (size / 8) * (size / 8);
        this.d1 = new Dense(flat, 64, true);
        this.d2 = new Dense(64, classes.length, false);
        this.params = [this.c1, this.c2, this.c3, this.d1, this.d2];
    }

    init (rng) { for (const l of this.params) l.init(rng); return this; }

    forward (x)
    {
        const a1 = this.c1.forward(x);  const q1 = this.p1.forward(a1);
        const a2 = this.c2.forward(q1.out); const q2 = this.p2.forward(a2);
        const a3 = this.c3.forward(q2.out); const q3 = this.p3.forward(a3);
        const e = this.d1.forward(q3.out);
        const z = this.d2.forward(e);
        return { x, a1, q1, a2, q2, a3, q3, e, z, p: softmax(Array.from(z)) };
    }

    // Accumulates gradients for one sample; returns loss
    backward (f, label)
    {
        const dz = new Float32Array(f.p.length);
        for (let i = 0; i < dz.length; i++) dz[i] = f.p[i] - (i === label ? 1 : 0);
        const de = this.d2.backward(f.e, f.z, dz);
        const dq3 = this.d1.backward(f.q3.out, f.e, de);
        const da3 = this.p3.backward(dq3, f.q3.arg);
        const dq2 = this.c3.backward(f.q2.out, f.a3, da3);
        const da2 = this.p2.backward(dq2, f.q2.arg);
        const dq1 = this.c2.backward(f.q1.out, f.a2, da2);
        const da1 = this.p1.backward(dq1, f.q1.arg);
        this.c1.backward(f.x, f.a1, da1, false);
        return -Math.log(Math.max(1e-9, f.p[label]));
    }

    // Adam optimiser step over the accumulated gradients
    step (lr, batch, t)
    {
        const b1 = 0.9, b2 = 0.999, eps = 1e-8;
        const c1 = 1 - Math.pow(b1, t), c2 = 1 - Math.pow(b2, t);
        for (const l of this.params)
        {
            for (const [p, g, key] of [[l.w, l.gw, 'w'], [l.b, l.gb, 'b']])
            {
                l['m' + key] ||= new Float32Array(p.length);
                l['v' + key] ||= new Float32Array(p.length);
                const m = l['m' + key], v = l['v' + key];
                for (let i = 0; i < p.length; i++)
                {
                    const gi = g[i] / batch + (key === 'w' ? 1e-4 * p[i] : 0);
                    m[i] = b1 * m[i] + (1 - b1) * gi;
                    v[i] = b2 * v[i] + (1 - b2) * gi * gi;
                    p[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + eps);
                    g[i] = 0;
                }
            }
        }
    }

    toJSON ()
    {
        const r = (a) => Array.from(a, v => Math.round(v * 1e5) / 1e5);
        const layers = {};
        for (const k of ['c1', 'c2', 'c3', 'd1', 'd2']) layers[k] = { w: r(this[k].w), b: r(this[k].b) };
        return { classes: this.classes, size: this.size, layers };
    }

    static fromJSON (json)
    {
        const net = new CNN(json.classes, json.size);
        for (const k of ['c1', 'c2', 'c3', 'd1', 'd2'])
        {
            net[k].w.set(json.layers[k].w);
            net[k].b.set(json.layers[k].b);
        }
        return net;
    }
}
