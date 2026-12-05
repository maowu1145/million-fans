#!/usr/bin/env bash
set -euo pipefail

mkdir -p /opt/million-fans /var/lib/million-fans
cp /tmp/million_fans_server.py /opt/million-fans/server.py
chmod 755 /opt/million-fans/server.py
rm -f /tmp/million_fans_server.py

cat > /etc/systemd/system/million-fans.service <<'EOF'
[Unit]
Description=Maowu Million Fans Bilibili Toy Card Pool Service
After=network.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 /opt/million-fans/server.py
Restart=always
RestartSec=2
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now million-fans.service
systemctl restart million-fans.service
sleep 1
systemctl is-active million-fans.service

cp /etc/boxob-tea/nginx.conf /etc/boxob-tea/nginx.conf.bak.millionfans

python3 - <<'PY'
p = "/etc/boxob-tea/nginx.conf"
txt = open(p).read()
block = """    location /v1/million-fans/ {
      limit_req zone=boxob_api_security burst=30 nodelay;
      limit_req_status 429;
      client_body_timeout 10s;
      client_max_body_size 16k;
      proxy_set_header X-Request-ID $request_id;
      proxy_pass http://127.0.0.1:18948;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-For $remote_addr;
      proxy_set_header X-Forwarded-Proto https;
      proxy_read_timeout 10s;
    }
"""
if "/v1/million-fans/" not in txt:
    target = "    location /v1/gift2026/ {"
    assert target in txt, "target block not found"
    txt = txt.replace(target, block + target, 1)
    open(p, "w").write(txt)
    print("Added /v1/million-fans/ route to nginx.conf")
else:
    print("Route already present")
PY

/usr/sbin/nginx -t -c /etc/boxob-tea/nginx.conf
/usr/sbin/nginx -s reload -c /etc/boxob-tea/nginx.conf
echo "DEPLOY_SUCCESS"
