'use client';

import { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { useArciumProvider } from 'arcium-frontend-sdk/react';
import { executeEncryptedCall } from 'arcium-frontend-sdk';
import { PublicKey, Keypair, SystemProgram } from '@solana/web3.js';
import { Program, AnchorProvider, Idl } from '@coral-xyz/anchor';
import idl from '../idl.json';

const WalletMultiButton = dynamic(
  () => import('@solana/wallet-adapter-react-ui').then((mod) => mod.WalletMultiButton),
  { ssr: false }
);

import ProgressSteps from './ProgressSteps';

const PROGRAM_ID = new PublicKey(idl.address);

export default function VotingPoll() {
  const { connected, publicKey, signTransaction, signAllTransactions } = useWallet();
  const { connection } = useConnection();
  const { provider: arciumProvider, isReady: providerReady } = useArciumProvider();
  
  const [pollPubkey, setPollPubkey] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'initializing' | 'processing' | 'success' | 'error'>('idle');
  const [logs, setLogs] = useState<string[]>([]);

  const addLog = (msg: string) => setLogs(prev => [...prev, `${new Date().toLocaleTimeString()}: ${msg}`]);

  useEffect(() => {
    const saved = localStorage.getItem('poll_pubkey');
    if (saved) setPollPubkey(saved);
  }, []);

  const anchorProvider = useMemo(() => {
    if (!connected || !publicKey || !signTransaction || !signAllTransactions) return null;
    return new AnchorProvider(connection, {
        publicKey,
        signTransaction,
        signAllTransactions
    }, { preflightCommitment: 'processed' });
  }, [connected, publicKey, connection, signTransaction, signAllTransactions]);

  const initializePoll = async () => {
    if (!anchorProvider) return;
    try {
        setStatus('initializing');
        addLog('Initializing Poll...');
        const program = new Program(idl as Idl, anchorProvider);
        const pollKeypair = Keypair.generate();
        
        await program.methods.initializePoll()
            .accounts({
                poll: pollKeypair.publicKey,
                payer: anchorProvider.publicKey,
                systemProgram: SystemProgram.programId,
            })
            .signers([pollKeypair])
            .rpc();

        const pubkeyStr = pollKeypair.publicKey.toString();
        setPollPubkey(pubkeyStr);
        localStorage.setItem('poll_pubkey', pubkeyStr);
        addLog(`Poll Initialized: ${pubkeyStr}`);
        setStatus('idle');
    } catch (err: any) {
        console.error(err);
        addLog(`Init Error: ${err.message}`);
        setStatus('error');
    }
  };

  const handleVote = async (option: 'A' | 'B') => {
    if (!connected || !providerReady || !arciumProvider || !pollPubkey) return;

    try {
      setStatus('processing');
      const voteVector = option === 'A' ? [1n, 0n] : [0n, 1n];
      addLog(`Encrypting vote for Option ${option} (${voteVector})...`);

      const txResult = await executeEncryptedCall({
        provider: arciumProvider,
        programId: PROGRAM_ID.toString(),
        compDefOffset: 'vote',
        values: voteVector,
        // @ts-ignore
        accounts: {
            poll: new PublicKey(pollPubkey)
        },
        computeBudget: { cuPriceMicro: 1000, cuLimit: 1_400_000 },
      });

      addLog(`Vote submitted! Sig: ${txResult.signature.slice(0, 8)}...`);
      setStatus('success');
      setTimeout(() => setStatus('idle'), 3000);

    } catch (err: any) {
      console.error(err);
      addLog(`Error: ${err.message}`);
      setStatus('error');
    }
  };

  const steps = ['Encrypt Vote', 'Submit Tx', 'Count Ballot'];
  let currentStep = 0;
  if (status === 'processing') currentStep = 1;
  else if (status === 'success') currentStep = 3;
  else if (status === 'idle') currentStep = -1;

  return (
    <div className="max-w-3xl mx-auto p-6">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold text-gray-800 dark:text-white">Private Voting Poll</h1>
        <WalletMultiButton />
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-8 border border-gray-200 dark:border-gray-700">
        <h2 className="text-2xl font-semibold mb-6 text-center text-gray-700 dark:text-gray-300">
            What is the best fruit?
        </h2>

        {!connected ? (
             <div className="text-center p-4 bg-gray-100 dark:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300">
                Please connect wallet to vote.
             </div>
        ) : !pollPubkey ? (
             <div className="text-center">
                 <button 
                    onClick={initializePoll}
                    disabled={status === 'initializing'}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded transition-colors"
                 >
                     {status === 'initializing' ? 'Initializing...' : 'Initialize Poll'}
                 </button>
             </div>
        ) : (
            <>
                <div className="grid grid-cols-2 gap-6 mb-8">
                    <button 
                        onClick={() => handleVote('A')}
                        disabled={status === 'processing'}
                        className="flex flex-col items-center justify-center p-6 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 border-2 border-red-200 dark:border-red-800 rounded-xl transition-all transform hover:scale-105 disabled:opacity-50 disabled:scale-100"
                    >
                        <span className="text-4xl mb-2">🍎</span>
                        <span className="text-xl font-bold text-red-700 dark:text-red-300">Apple</span>
                    </button>
                    <button 
                        onClick={() => handleVote('B')}
                        disabled={status === 'processing'}
                        className="flex flex-col items-center justify-center p-6 bg-yellow-100 dark:bg-yellow-900/30 hover:bg-yellow-200 dark:hover:bg-yellow-900/50 border-2 border-yellow-200 dark:border-yellow-800 rounded-xl transition-all transform hover:scale-105 disabled:opacity-50 disabled:scale-100"
                    >
                        <span className="text-4xl mb-2">🍌</span>
                        <span className="text-xl font-bold text-yellow-700 dark:text-yellow-300">Banana</span>
                    </button>
                </div>

                {status !== 'idle' && status !== 'initializing' && (
                    <div className="mb-8 max-w-sm mx-auto">
                        <ProgressSteps 
                            currentStep={currentStep} 
                            steps={steps} 
                            status={status === 'error' ? 'error' : status === 'success' ? 'success' : 'processing'} 
                        />
                    </div>
                )}
            </>
        )}

        <div className="text-center text-xs text-gray-400 mb-6">
            Votes are encrypted and counted privately by Arcium nodes.
            {pollPubkey && (
                <div className="mt-2">
                    Poll: {pollPubkey.slice(0,6)}...
                    <button onClick={() => {localStorage.removeItem('poll_pubkey'); setPollPubkey(null)}} className="ml-2 text-red-500 hover:underline">Reset</button>
                </div>
            )}
        </div>

        {/* Logs */}
        <div className="bg-gray-900 text-green-400 p-4 rounded-xl font-mono text-xs h-40 overflow-y-auto shadow-inner border border-gray-800">
            <div className="text-gray-500 mb-2 border-b border-gray-800 pb-1 font-bold">Activity Log</div>
            {logs.length === 0 && <span className="text-gray-700 italic">Ready.</span>}
            {logs.map((l, i) => <div key={i} className="mb-1 break-words">{l}</div>)}
        </div>
      </div>
    </div>
  );
}