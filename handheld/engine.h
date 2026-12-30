#ifndef XIANGQI_HANDHELD_ENGINE_H
#define XIANGQI_HANDHELD_ENGINE_H

#include <SDL.h>
#include <stdlib.h>
#include <string.h>

// Black is 0, White is 1. The game still validates the chosen move in rules.js.
typedef struct { int code, priority; } CpuMove;
typedef struct { Uint64 deadline; int expired; } CpuClock;
// Even a chariot has at most eight horizontal and nine vertical destinations.
enum { CPU_CAPACITY = 16 * 17, CPU_INFINITY = 1000000 };

static int cpuSide(char p) { return p == '.' ? -1 : p < 'a'; }
static int cpuType(char p) { return p | 32; }

static int cpuValue(char p) {
    switch (cpuType(p)) {
    case 'k': return 10000;
    case 'r': return 950;
    case 'c': return 460;
    case 'h': return 420;
    case 'a': case 'e': return 220;
    case 'p': return 100;
    default: return 0;
    }
}

// Caller excludes friendly targets. As in inCheck(), a pinned enemy still
// attacks the king according to its movement pattern.
static int cpuPattern(const char *b, int from, int to, int side) {
    int x = from % 9, y = from / 9, tx = to % 9, ty = to / 9;
    int dx = tx - x, dy = ty - y, ax = abs(dx), ay = abs(dy);
    int palace = tx >= 3 && tx <= 5 && (side ? ty >= 7 : ty <= 2);
    int type = cpuType(b[from]);
    switch (type) {
    case 'p':
        return (!dx && dy == (side ? -1 : 1)) ||
               (!dy && ax == 1 && (side ? y <= 4 : y >= 5));
    case 'h':
        return ax * ay == 2 && b[from + dx / 2 + 9 * (dy / 2)] == '.';
    case 'e':
        return (side ? ty >= 5 : ty <= 4) && ax == 2 && ay == 2 && b[(from + to) / 2] == '.';
    case 'a':
        return palace && ax == 1 && ay == 1;
    case 'k':
        if (palace && ax + ay == 1) return 1;
        if (dx || cpuType(b[to]) != 'k') return 0;
        break;
    case 'r': case 'c':
        if (dx && dy) return 0;
        break;
    default: return 0;
    }
    int step = (to > from ? 1 : -1) * (dx ? 1 : 9);
    int screens = type == 'c' && b[to] != '.';
    for (int i = from + step; i != to; i += step)
        if (b[i] != '.' && --screens < 0) return 0;
    return !screens;
}

static int cpuChecked(const char *b, int side, int king, const int *enemy, int count) {
    for (int i = 0; i < count; ++i) {
        int from = enemy[i];
        // Skip the square of a captured enemy during a trial move.
        if (cpuSide(b[from]) != side && cpuPattern(b, from, king, !side)) return 1;
    }
    return 0;
}

// Null output is a leaf probe. Stop at the first legal reply, but still
// distinguish a terminal position from one that can be evaluated.
static int cpuMoves(char *b, int side, CpuMove *out, int *check) {
    int enemy[16], n = 0, king = -1, count = 0;
    for (int i = 0; i < 90; ++i) {
        if (b[i] == (side ? 'K' : 'k')) king = i;
        if (cpuSide(b[i]) == !side) {
            if (n == 16) return 0;
            enemy[n++] = i;
        }
    }
    if (king < 0) return 0;
    if (check) *check = cpuChecked(b, side, king, enemy, n);
    for (int from = 0; from < 90; ++from) {
        char p = b[from];
        if (cpuSide(p) != side) continue;
        for (int to = 0; to < 90; ++to) {
            char target = b[to];
            if (cpuSide(target) == side || !cpuPattern(b, from, to, side)) continue;
            b[to] = p;
            b[from] = '.';
            int illegal = cpuChecked(b, side, from == king ? to : king, enemy, n);
            b[from] = p;
            b[to] = target;
            if (illegal) continue;
            if (!out) return 1;
            if (count == CPU_CAPACITY) return count;
            // Stable insertion keeps ascending from/to order on equal priorities.
            int priority = target == '.' ? 0 : 10 * cpuValue(target) - cpuValue(p);
            int j = count++;
            while (j && out[j - 1].priority < priority) {
                out[j] = out[j - 1];
                --j;
            }
            out[j] = (CpuMove){from * 90 + to, priority};
        }
    }
    return count;
}

static int cpuEvaluate(const char *b, int side) {
    int total = 0;
    for (int i = 0; i < 90; ++i) {
        char p = b[i];
        if (p == '.') continue;
        int type = cpuType(p), value = cpuValue(p);
        int advance = cpuSide(p) ? 9 - i / 9 : i / 9;
        int center = 4 - abs(i % 9 - 4);
        if (type == 'p') value += 9 * advance + (advance >= 5 ? 28 + center * 4 : 0);
        if (type == 'h' || type == 'c' || type == 'r')
            value += 6 * center + 4 * (advance > 6 ? 6 : advance);
        total += cpuSide(p) == side ? value : -value;
    }
    return total;
}

static int cpuSearch(char *b, int side, int depth, int alpha, int beta, CpuClock *clock) {
    if (SDL_GetPerformanceCounter() >= clock->deadline) {
        clock->expired = 1;
        return 0;
    }
    if (!depth) {
        int check;
        if (!cpuMoves(b, side, NULL, &check)) return -100000;
        return cpuEvaluate(b, side) - 18 * check;
    }
    CpuMove moves[CPU_CAPACITY];
    int n = cpuMoves(b, side, moves, NULL);
    if (!n) return -100000 - depth;
    for (int i = 0; i < n; ++i) {
        int from = moves[i].code / 90, to = moves[i].code % 90;
        char target = b[to];
        b[to] = b[from];
        b[from] = '.';
        int score = -cpuSearch(b, !side, depth - 1, -beta, -alpha, clock);
        b[from] = b[to];
        b[to] = target;
        if (clock->expired || score >= beta) return score;
        if (score > alpha) alpha = score;
    }
    return alpha;
}

static int cpuChoice(const char *board, int difficulty) {
    if (!board || (difficulty != 1 && difficulty != 2 && difficulty != 4)) return -1;
    CpuClock clock = { SDL_GetPerformanceCounter() + SDL_GetPerformanceFrequency() * 3 / 4, 0 };
    char b[90];
    memcpy(b, board, sizeof b);
    CpuMove moves[CPU_CAPACITY];
    int count = cpuMoves(b, 0, moves, NULL);
    if (!count) return -1;
    int best = moves[0].code;
    for (int depth = 1; depth <= difficulty; ++depth) {
        int candidate = best;
        double high = -CPU_INFINITY;
        // Search the previous winner first, then the original ordered list.
        for (int i = -1; i < count; ++i) {
            int code = i < 0 ? best : moves[i].code;
            if (i >= 0 && code == best) continue;
            int from = code / 90, to = code % 90;
            char target = b[to];
            b[to] = b[from];
            b[from] = '.';
            int beta = difficulty == 1 ? CPU_INFINITY : -(int)high;
            double score = -cpuSearch(b, 1, depth - 1, -CPU_INFINITY, beta, &clock);
            b[from] = b[to];
            b[to] = target;
            if (clock.expired) return best;
            if (difficulty == 1) score += ((double)rand() / (RAND_MAX + 1.0) - .5) * 95;
            if (score > high) { high = score; candidate = code; }
        }
        best = candidate;
    }
    return best;
}

#endif
