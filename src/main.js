import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import router from "./router.js";
import { initAuth } from "./store.js";
import "./styles.css";

initAuth();
createApp(App).use(createPinia()).use(router).mount("#app");
