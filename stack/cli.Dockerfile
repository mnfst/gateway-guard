# The mnfst CLI of a pull request, built from its source. It is built and run in a container, so
# the pull request's code never runs next to the tests.
FROM node:24-alpine AS build
WORKDIR /source
COPY package.json package-lock.json ./
COPY packages/shared packages/shared
COPY packages/cli packages/cli
COPY .claude/skills/mnfst-cli .claude/skills/mnfst-cli
RUN npm ci -w packages/shared -w packages/cli --ignore-scripts --no-audit --no-fund --loglevel=error
RUN npm run build -w packages/shared && npm run build -w packages/cli

# Only what npm publishes, so a file missing from the package is noticed.
RUN cd packages/cli && npm pack --ignore-scripts --pack-destination /tmp && mv /tmp/*.tgz /tmp/cli.tgz

FROM node:24-alpine
COPY --from=build /tmp/cli.tgz /tmp/
RUN npm install --global --no-audit --no-fund /tmp/cli.tgz
ENTRYPOINT ["mnfst"]
