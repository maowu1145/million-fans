#!/usr/bin/env python3
"""
《百万粉之一》Opt-In Shared Fan Card Pool Service (https://api.mowulemm.com/v1/million-fans/)
Stores ONLY voluntary user-submitted fan cards (Bilibili nickname, official hdslb avatar URL,
and whitelisted preset tags). Hashes openId/clientKey with SHA-256 so raw identifiers are never exposed.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

PORT = int(os.environ.get("MILLION_FANS_PORT", "18948"))
DB_PATH = os.environ.get("MILLION_FANS_DB", "/var/lib/million-fans/cards.sqlite3")
HASH_SALT = os.environ.get("MILLION_FANS_SALT", "maowu-million-fans-2026-v1")

RARITY_ORDER = ["N", "R", "SR", "SSR", "UR"]
BILI_AVATAR_RE = re.compile(
    r"^https://(?:i[0-9]|s[0-9])\.hdslb\.com/bfs/[A-Za-z0-9_./@%-]{4,220}$"
)
CLIENT_KEY_RE = re.compile(r"^[A-Za-z0-9_.:-]{8,128}$")

ALLOWED_SINGLE_TAGS = {
    "gender": {"女生 ♀", "男生 ♂", "保密星人 ✦", "猫巫挂件 🐾"},
    "age": {"10后小孩哥姐", "05后大学生", "00后冲浪主力", "95后打工人", "90后资深派", "冻龄保密派"},
    "region": {
        "广东", "江浙沪", "京津冀", "川渝", "山东", "两湖",
        "东北", "河南中原", "福建", "皖赣", "西北", "云贵桂",
        "港澳台", "海外时差党",
    },
    "zodiac": {
        "白羊座", "金牛座", "双子座", "巨蟹座", "狮子座", "处女座",
        "天秤座", "天蝎座", "射手座", "摩羯座", "水瓶座", "双鱼座",
    },
    "fanBadge": {
        "百万前见证者", "远古开荒老粉", "期期一键三连",
        "弹幕常驻气氛组", "刚入坑新粉", "野生安利自来水",
    },
    "motto": {
        "百万分之一的相遇，很高兴认识你！",
        "求捞同城同星座的神奇猫巫同好！",
        "只要你也喜欢猫巫，我们就是异父异母的亲友！",
        "表面高冷i人，其实超想在星海被你抽中✦",
        "今天也在认真生活，顺便蹲一个聊得来的搭子！",
        "愿刷到这张卡的你，接下来一整周都好运爆棚！",
        "深夜冲浪选手报到，有人一起聊游戏追番吗！",
        "深夜冲浪选手报到，有人一起聊游戏追番吗？",
        "把我的好运分你一半，抽到我就是SSR级开心！",
    },
}

ALLOWED_MULTI_TAGS = {
    "mbti": (
        2,
        {
            "INFP 治愈蝴蝶", "ENFP 快乐修勾", "INTJ 冷静军师", "ENTP 脑洞辩手",
            "INFJ 温柔先知", "ISFP 浪漫画师", "ISTP 淡定大佬", "ESFP 气氛组长",
            "纯血社恐i人", "社交悍匪e人", "情绪稳定卡皮巴拉", "外冷内热慢热星",
        },
    ),
    "hobbies": (
        4,
        {
            "二次元浓度超标", "单机主机党", "手游开黑", "吸猫体质",
            "修勾信徒", "深夜干饭王", "奶茶咖啡续命", "耳机音乐党",
            "画画/摄影", "考公考研上岸中", "摸鱼打工人", "谷子/手办控",
            "科幻宇宙迷", "熬夜冠军", "特种兵旅行", "宅家冬眠型",
        },
    ),
}

ALLOWED_SYNERGIES = {
    "猫巫星海旅人",
    "赛博修仙宗师",
    "双倍毛茸茸守护者",
    "次元破壁梦想家",
    "第九艺术头号玩家",
    "快乐星球永动机",
    "被窝结界封印者",
    "猫巫星海护法",
}

ALLOWED_EMOJIS = {
    "🐱", "🦊", "🐰", "🐼", "🐨", "🐯", "🦁", "🐸",
    "🐣", "🦄", "🐳", "🦋", "🌸", "⭐", "🌙", "🎮", "👑", "🐾",
}


def hash_key(raw_key: str) -> str:
    return hashlib.sha256(f"{HASH_SALT}:{raw_key}".encode("utf-8")).hexdigest()


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


def init_db() -> None:
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    with get_db() as db:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS fan_cards (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                card_id TEXT UNIQUE,
                owner_hash TEXT UNIQUE NOT NULL,
                nickname TEXT NOT NULL,
                avatar_url TEXT,
                avatar_emoji TEXT NOT NULL DEFAULT '🐱',
                rarity TEXT NOT NULL DEFAULT 'R',
                synergy_title TEXT NOT NULL DEFAULT '猫巫星海旅人',
                tags_json TEXT NOT NULL,
                likes INTEGER NOT NULL DEFAULT 1,
                drawn_count INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )
            """
        )
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS card_likes (
                voter_hash TEXT NOT NULL,
                card_id TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (voter_hash, card_id)
            )
            """
        )
        db.execute("CREATE INDEX IF NOT EXISTS idx_fan_cards_likes ON fan_cards(likes DESC, seq ASC)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_fan_cards_card_id ON fan_cards(card_id)")


def sanitize_nickname(raw: object) -> str:
    if not isinstance(raw, str):
        return ""
    cleaned = re.sub(r"[\x00-\x1f\x7f<>\"'`]", "", raw).strip()
    return cleaned[:20]


def sanitize_avatar_url(raw: object) -> str | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    u = raw.strip()
    if u.startswith("//"):
        u = "https:" + u
    elif u.startswith("http://"):
        u = "https://" + u[7:]
    if BILI_AVATAR_RE.fullmatch(u):
        return u
    return None


def sanitize_tags(raw_tags: object) -> dict:
    if not isinstance(raw_tags, dict):
        raw_tags = {}
    out: dict = {}
    for k, allowed in ALLOWED_SINGLE_TAGS.items():
        val = raw_tags.get(k)
        if isinstance(val, str) and val in allowed:
            out[k] = val
    for k, (max_n, allowed) in ALLOWED_MULTI_TAGS.items():
        vals = raw_tags.get(k)
        if isinstance(vals, list):
            picked = []
            for v in vals:
                if isinstance(v, str) and v in allowed and v not in picked:
                    picked.append(v)
                    if len(picked) >= max_n:
                        break
            out[k] = picked
        else:
            out[k] = []
    return out


def evolved_rarity(base_rarity: str, likes: int) -> str:
    r = base_rarity if base_rarity in RARITY_ORDER else "R"
    like_tier = "N"
    if likes >= 80:
        like_tier = "UR"
    elif likes >= 38:
        like_tier = "SSR"
    elif likes >= 16:
        like_tier = "SR"
    elif likes >= 5:
        like_tier = "R"
    return RARITY_ORDER[max(RARITY_ORDER.index(r), RARITY_ORDER.index(like_tier))]


def row_to_card(row: sqlite3.Row, viewer_hash: str | None = None) -> dict:
    try:
        tags = json.loads(row["tags_json"])
    except Exception:
        tags = {}
    return {
        "id": row["card_id"],
        "nickname": row["nickname"],
        "avatarUrl": row["avatar_url"],
        "avatarEmoji": row["avatar_emoji"],
        "rarity": evolved_rarity(row["rarity"], row["likes"]),
        "synergyTitle": row["synergy_title"],
        "tags": tags,
        "likes": row["likes"],
        "drawnCount": row["drawn_count"],
        "isMine": bool(viewer_hash and row["owner_hash"] == viewer_hash),
        "isCloudReal": True,
        "createdAt": row["created_at"] * 1000,
    }


def normalize_card_id_query(raw_code: str) -> str | None:
    txt = (raw_code or "").strip().upper().lstrip("#")
    m = re.fullmatch(r"MW-(\d{1,7})", txt) or re.fullmatch(r"MW(\d{1,7})", txt) or re.fullmatch(r"(\d{1,7})", txt)
    if not m:
        return None
    num = int(m.group(1))
    if num <= 0:
        return None
    return f"MW-{num:04d}" if num < 10000 else f"MW-{num:05d}"


class FanPoolHandler(BaseHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass

    def reply(self, status: int, data: dict) -> None:
        raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self.reply(200, {})

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        qs = parse_qs(parsed.query)

        if path == "/v1/million-fans/health":
            with get_db() as db:
                total = db.execute("SELECT COUNT(*) FROM fan_cards").fetchone()[0]
            return self.reply(200, {"ok": True, "totalCards": total})

        raw_ck = (qs.get("clientKey") or [""])[0].strip()
        viewer_hash = hash_key(raw_ck) if CLIENT_KEY_RE.fullmatch(raw_ck) else None

        if path == "/v1/million-fans/card":
            raw_code = (qs.get("code") or [""])[0]
            cid = normalize_card_id_query(raw_code)
            if not cid:
                return self.reply(404, {"ok": False, "error": "not_found"})
            with get_db() as db:
                # Match either 4-digit or 5-digit zero-padded MW-xxxx / MW-xxxxx
                num = int(cid.split("-")[1])
                c4, c5 = f"MW-{num:04d}", f"MW-{num:05d}"
                row = db.execute(
                    "SELECT * FROM fan_cards WHERE card_id IN (?, ?) LIMIT 1",
                    (c4, c5),
                ).fetchone()
                if not row:
                    return self.reply(404, {"ok": False, "error": "not_found"})
                return self.reply(200, {"ok": True, "card": row_to_card(row, viewer_hash)})

        if path == "/v1/million-fans/draw":
            raw_ex = (qs.get("exclude") or [""])[0]
            exclude_ids = [
                x.strip().upper()
                for x in raw_ex.split(",")
                if re.fullmatch(r"MW-\d{4,7}", x.strip().upper())
            ][:80]

            with get_db() as db:
                total = db.execute("SELECT COUNT(*) FROM fan_cards").fetchone()[0]
                row = None
                if exclude_ids and viewer_hash:
                    placeholders = ",".join("?" for _ in exclude_ids)
                    row = db.execute(
                        f"SELECT * FROM fan_cards WHERE owner_hash != ? AND card_id NOT IN ({placeholders}) ORDER BY RANDOM() LIMIT 1",
                        [viewer_hash, *exclude_ids],
                    ).fetchone()
                elif exclude_ids:
                    placeholders = ",".join("?" for _ in exclude_ids)
                    row = db.execute(
                        f"SELECT * FROM fan_cards WHERE card_id NOT IN ({placeholders}) ORDER BY RANDOM() LIMIT 1",
                        exclude_ids,
                    ).fetchone()

                if not row and viewer_hash:
                    row = db.execute(
                        "SELECT * FROM fan_cards WHERE owner_hash != ? ORDER BY RANDOM() LIMIT 1",
                        (viewer_hash,),
                    ).fetchone()
                if not row:
                    row = db.execute("SELECT * FROM fan_cards ORDER BY RANDOM() LIMIT 1").fetchone()

                if not row:
                    return self.reply(200, {"ok": True, "card": None, "totalCards": 0})

                db.execute(
                    "UPDATE fan_cards SET drawn_count = drawn_count + 1 WHERE seq = ?",
                    (row["seq"],),
                )
                return self.reply(200, {"ok": True, "card": row_to_card(row, viewer_hash), "totalCards": total})

        if path == "/v1/million-fans/leaderboard":
            try:
                limit = max(1, min(50, int((qs.get("limit") or ["30"])[0])))
            except ValueError:
                limit = 30
            with get_db() as db:
                total = db.execute("SELECT COUNT(*) FROM fan_cards").fetchone()[0]
                rows = db.execute(
                    "SELECT * FROM fan_cards ORDER BY likes DESC, seq ASC LIMIT ?",
                    (limit,),
                ).fetchall()
                items = [row_to_card(r, viewer_hash) for r in rows]

                my_card = None
                my_rank = None
                if viewer_hash:
                    me_row = db.execute(
                        "SELECT * FROM fan_cards WHERE owner_hash = ? LIMIT 1",
                        (viewer_hash,),
                    ).fetchone()
                    if me_row:
                        my_card = row_to_card(me_row, viewer_hash)
                        higher = db.execute(
                            "SELECT COUNT(*) FROM fan_cards WHERE likes > ? OR (likes = ? AND seq < ?)",
                            (me_row["likes"], me_row["likes"], me_row["seq"]),
                        ).fetchone()[0]
                        my_rank = higher + 1

                return self.reply(
                    200,
                    {
                        "ok": True,
                        "items": items,
                        "myCard": my_card,
                        "myRank": my_rank,
                        "totalCards": total,
                    },
                )

        return self.reply(404, {"ok": False, "error": "not_found"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size <= 0 or size > 8192:
                return self.reply(413, {"ok": False, "error": "payload_too_large"})
            body = json.loads(self.rfile.read(size).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError("body must be object")
        except Exception:
            return self.reply(400, {"ok": False, "error": "invalid_json"})

        raw_ck = str(body.get("clientKey") or "").strip()
        if not CLIENT_KEY_RE.fullmatch(raw_ck):
            return self.reply(400, {"ok": False, "error": "invalid_client_key"})
        owner_hash = hash_key(raw_ck)
        now = int(time.time())

        if path == "/v1/million-fans/cards":
            nick = sanitize_nickname(body.get("nickname"))
            if not nick:
                return self.reply(400, {"ok": False, "error": "invalid_nickname"})
            av_url = sanitize_avatar_url(body.get("avatarUrl"))
            av_emoji = str(body.get("avatarEmoji") or "🐱")
            if av_emoji not in ALLOWED_EMOJIS:
                av_emoji = "🐱"
            rarity = str(body.get("rarity") or "R")
            if rarity not in RARITY_ORDER:
                rarity = "R"
            synergy = str(body.get("synergyTitle") or "猫巫星海旅人")
            if synergy not in ALLOWED_SYNERGIES:
                synergy = "猫巫星海旅人"
            tags = sanitize_tags(body.get("tags"))
            tags_json = json.dumps(tags, ensure_ascii=False, separators=(",", ":"))

            with get_db() as db:
                existing = db.execute(
                    "SELECT * FROM fan_cards WHERE owner_hash = ? LIMIT 1",
                    (owner_hash,),
                ).fetchone()
                if existing:
                    best_r = evolved_rarity(
                        RARITY_ORDER[max(RARITY_ORDER.index(rarity), RARITY_ORDER.index(existing["rarity"]))],
                        existing["likes"],
                    )
                    db.execute(
                        """
                        UPDATE fan_cards
                        SET nickname = ?, avatar_url = ?, avatar_emoji = ?, rarity = ?,
                            synergy_title = ?, tags_json = ?, updated_at = ?
                        WHERE seq = ?
                        """,
                        (nick, av_url, av_emoji, best_r, synergy, tags_json, now, existing["seq"]),
                    )
                    row = db.execute("SELECT * FROM fan_cards WHERE seq = ?", (existing["seq"],)).fetchone()
                else:
                    cur = db.execute(
                        """
                        INSERT INTO fan_cards (
                            card_id, owner_hash, nickname, avatar_url, avatar_emoji,
                            rarity, synergy_title, tags_json, likes, drawn_count, created_at, updated_at
                        ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
                        """,
                        (owner_hash, nick, av_url, av_emoji, rarity, synergy, tags_json, now, now),
                    )
                    seq = cur.lastrowid
                    # Real cloud cards start at MW-01001 so they never collide with local starter seeds MW-0001..MW-0036!
                    cid = f"MW-{1000 + seq:05d}"
                    db.execute("UPDATE fan_cards SET card_id = ? WHERE seq = ?", (cid, seq))
                    row = db.execute("SELECT * FROM fan_cards WHERE seq = ?", (seq,)).fetchone()

                total = db.execute("SELECT COUNT(*) FROM fan_cards").fetchone()[0]
                return self.reply(200, {"ok": True, "card": row_to_card(row, owner_hash), "totalCards": total})

        if path == "/v1/million-fans/like":
            raw_cid = str(body.get("cardId") or "").strip().upper()
            if not re.fullmatch(r"MW-\d{4,7}", raw_cid):
                return self.reply(400, {"ok": False, "error": "invalid_card_id"})
            with get_db() as db:
                row = db.execute("SELECT * FROM fan_cards WHERE card_id = ? LIMIT 1", (raw_cid,)).fetchone()
                if not row:
                    return self.reply(404, {"ok": False, "error": "not_found"})
                cur = db.execute(
                    "INSERT OR IGNORE INTO card_likes (voter_hash, card_id, created_at) VALUES (?, ?, ?)",
                    (owner_hash, raw_cid, now),
                )
                added = cur.rowcount > 0
                if added:
                    new_likes = row["likes"] + 1
                    new_rarity = evolved_rarity(row["rarity"], new_likes)
                    db.execute(
                        "UPDATE fan_cards SET likes = ?, rarity = ? WHERE seq = ?",
                        (new_likes, new_rarity, row["seq"]),
                    )
                else:
                    new_likes = row["likes"]
                    new_rarity = evolved_rarity(row["rarity"], new_likes)
                return self.reply(200, {"ok": True, "added": added, "likes": new_likes, "rarity": new_rarity})

        return self.reply(404, {"ok": False, "error": "not_found"})


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), FanPoolHandler)
    print(f"Million Fans API listening on 127.0.0.1:{PORT} (db={DB_PATH})", flush=True)
    server.serve_forever()
