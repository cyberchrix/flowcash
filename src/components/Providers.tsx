"use client";

import { NavigationProvider } from "@/contexts/NavigationContext";
import { ModalProvider } from "@/contexts/ModalContext";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { GlobalModals } from "./GlobalModals";
import { ScrollToTop } from "./ScrollToTop";
import { BackgroundGradient } from "./BackgroundGradient";
import { SideNav } from "./SideNav";
import { AssistantWindow } from "./AssistantWindow";
import { DeviceLock } from "./DeviceLock";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LocaleProvider>
    <ThemeProvider>
      <BackgroundGradient />
      <DeviceLock>
        <NavigationProvider>
          <ModalProvider>
            <ToastProvider>
              <ScrollToTop />
              <SideNav />
              {children}
              <AssistantWindow />
              <GlobalModals />
            </ToastProvider>
          </ModalProvider>
        </NavigationProvider>
      </DeviceLock>
    </ThemeProvider>
    </LocaleProvider>
  );
}

