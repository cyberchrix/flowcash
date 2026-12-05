"use client";

import { motion } from "framer-motion";

export function SplashScreen() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-flowBg">
      <motion.div
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <img src="/availo-loader.svg" alt="Availo" width={112} height={56} className="h-auto w-28 motion-reduce:hidden" />
        <img src="/availo-mark.svg" alt="" width={112} height={56} className="hidden h-auto w-28 motion-reduce:block" />
      </motion.div>
    </div>
  );
}
