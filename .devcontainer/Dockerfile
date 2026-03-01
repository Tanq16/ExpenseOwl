FROM alpine

# Install dependencies
RUN apk add --no-cache \
    bash \
    git \
    make \
    go \
    nodejs \
    npm \
    yarn \
    zsh \
    curl

# Set up Go environment
# ENV GOPATH=$WORKSPACE/cmd/expenseowl
# ENV PATH=$PATH:$GOPATH/bin

# Set up Node.js environment
ENV NODE_ENV=development

# Create and set the working directory
WORKDIR $WORKSPACE

# Install TypeScript and React globally (optional, can also be project-specific)
RUN npm install -g typescript

# Install additional tools (optional)
RUN npm install -g nodemon

RUN echo "exec zsh" >> ~/.bashrc

RUN sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/master/tools/install.sh)"
