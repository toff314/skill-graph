import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import router from "./router.js";
import { initRole } from "./store.js";
import "./styles.css";

initRole();
createApp(App).use(createPinia()).use(router).mount("#app");
