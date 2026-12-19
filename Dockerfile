# Inspection recipe for the published preview. No repository files or secrets.
FROM node:22-bookworm-slim
RUN npm install --global --ignore-scripts --no-audit --no-fund @piyush01singh/skillpick@1.0.0-preview.3 \
    && npm cache clean --force
ENV HOME=/home/node
USER node
WORKDIR /home/node
RUN mkdir -p /home/node/.skillpick
# Keep independently licensed assets out of image layers. Reserve stdout for MCP.
CMD ["sh", "-ec", "if [ ! -s \"$HOME/.skillpick/current\" ]; then skillpick update >&2; fi; exec skillpick serve"]
