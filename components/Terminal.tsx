import React, { useEffect, useState, useRef } from 'react';

const LOG_MESSAGES = [
    "Initializing heuristic engine...",
    "Parsing Abstract Syntax Tree (AST)...",
    "Detecting injection vectors...",
    "Connecting to Neural Network (v2.1)...",
    "Analyzing control flow graphs...",
    "Checking against OWASP database...",
    "Calculating entropy...",
    "Finalizing risk assessment..."
];

const Terminal: React.FC = () => {
    const [lines, setLines] = useState<string[]>([]);
    const endRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let currentIndex = 0;
        const interval = setInterval(() => {
            if (currentIndex < LOG_MESSAGES.length) {
                const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
                setLines(prev => [...prev, `[${timestamp}] ${LOG_MESSAGES[currentIndex]}`]);
                currentIndex++;
            } else {
                clearInterval(interval);
            }
        }, 300); // Speed of logs

        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [lines]);

    return (
        <div className="w-full h-64 bg-black border border-cyber-700 rounded-lg p-4 font-mono text-sm overflow-hidden shadow-[0_0_20px_rgba(6,182,212,0.1)]">
            <div className="flex items-center justify-between mb-2 border-b border-gray-800 pb-2">
                <span className="text-xs text-cyber-500 font-bold uppercase tracking-widest">System Console</span>
                <div className="flex space-x-1.5">
                    <div className="w-2 h-2 rounded-full bg-red-500"></div>
                    <div className="w-2 h-2 rounded-full bg-yellow-500"></div>
                    <div className="w-2 h-2 rounded-full bg-green-500"></div>
                </div>
            </div>
            <div className="space-y-1 h-full overflow-y-auto pb-8">
                {lines.map((line, i) => (
                    <div key={i} className="text-green-500/90 text-xs">
                        <span className="text-cyber-500 mr-2">{'>'}</span>
                        {line}
                    </div>
                ))}
                <div ref={endRef} />
                <div className="animate-pulse text-cyber-500 font-bold">_</div>
            </div>
        </div>
    );
};

export default Terminal;