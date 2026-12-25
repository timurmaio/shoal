import "./styles/tokens.css"
import "./styles/app.css"
import { render } from "@solidjs/web"
import { App } from "./App"

const root = document.getElementById("root")
if (root) {
  render(() => <App />, root)
}
