FROM debian:trixie-slim

RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      kmahjongg dbus-x11 breeze-icon-theme fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*

ARG UID=501
RUN useradd -m -u "$UID" -c "Game User" gamer

USER gamer
ENV HOME=/home/gamer USER=gamer LANG=C.UTF-8 PATH=/usr/games:/usr/local/bin:/usr/bin:/bin
WORKDIR /home/gamer

CMD ["dbus-run-session", "--", "kmahjongg"]
