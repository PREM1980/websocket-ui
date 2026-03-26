# WebSocket UI

This project is an Angular application that provides a user interface for interacting with a WebSocket server. It includes components for chat functionality, tool approval processes, and message logging.

## Project Structure

The project is organized as follows:

```
websocket-ui
├── src
│   ├── app
│   │   ├── components
│   │   │   ├── chat
│   │   │   ├── tool-approval
│   │   │   └── message-log
│   │   ├── services
│   │   ├── models
│   │   ├── app.component.ts
│   │   ├── app.component.html
│   │   ├── app.component.scss
│   │   └── app.module.ts
│   ├── environments
│   ├── index.html
│   ├── main.ts
│   └── styles.scss
├── .env
├── angular.json
├── package.json
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.spec.json
└── README.md
```

## Setup Instructions

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd websocket-ui
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Run the application:**
   ```bash
   ng serve
   ```

4. **Open your browser:**
   Navigate to `http://localhost:4200` to view the application.

## Features

- **Chat Component:** Allows users to send and receive messages in real-time.
- **Tool Approval Component:** Manages the approval process for tools requested by the agent.
- **Message Log Component:** Displays a history of messages exchanged during the session.

## Environment Configuration

The application uses environment variables defined in the `.env` file for configuration. Ensure that the necessary variables are set before running the application.

## Contributing

Contributions are welcome! Please submit a pull request or open an issue for any enhancements or bug fixes.

## License

This project is licensed under the MIT License. See the LICENSE file for more details.