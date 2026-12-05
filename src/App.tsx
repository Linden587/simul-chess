                        {displayCols.map((x) => {
                            const piece = board[y][x];
                            const isDark = (x + y) % 2 === 1;
                            let bgClass = isDark 
                                ? (theme === 'dark' ? 'bg-[#1E1E1E]' : 'bg-[#D5CEC0]') 
                                : (theme === 'dark' ? 'bg-[#2A2A2A]' : 'bg-[#EAE4D7]');
                            
                            const isSelected = selectedSquare?.x === x && selectedSquare?.y === y;
                            const isLegal = legalMoves.some(m => m.x === x && m.y === y);
                            
                            const myMove = (view === 'local' && activeLocalPlayer === 'w') || (view === 'online' && playerColor === 'w') ? wMove : 
                                           (view === 'local' && activeLocalPlayer === 'b') || (view === 'online' && playerColor === 'b') ? bMove : null;
                            const isPendingDest = myMove && myMove.toX === x && myMove.toY === y;
                            const isPendingSource = myMove && myMove.fromX === x && myMove.fromY === y;

                            if (isSelected) bgClass = theme === 'dark' ? 'bg-[#404040]' : 'bg-[#C4BFAF]';
                            
                            return (
                                <div 
                                    key={x} 
                                    onClick={() => handleSquareClick(x, y)}
                                    className={`relative flex items-center justify-center cursor-pointer transition-colors duration-150 touch-manipulation ${bgClass}`}
                                >
                                    {isLegal && <div className={`absolute w-1/4 h-1/4 rounded-none ${takeSwitchEnabled ? 'bg-red-500' : 'bg-current'} opacity-60 pointer-events-none z-10`}></div>}
                                    {isPendingDest && <div className={`absolute inset-1 border-2 border-dashed ${myMove.ts ? 'border-red-500' : 'border-current'} opacity-40 pointer-events-none z-10`}></div>}
                                    {piece && (
                                        <div className={`w-3/4 h-3/4 transition-transform duration-300 ${isPendingSource ? 'opacity-30' : 'opacity-100'} z-0`}>
                                            <PieceIcon piece={piece} theme={theme} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ))}
             </div>

             <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center mt-2 gap-4">
                 {view === 'online' && (
                     <div className="flex flex-wrap justify-center items-center gap-3 font-mono text-sm border border-current p-3">
                         <span>ROOM: {roomCode} · YOU: {playerColor === 'w' ? 'WHITE' : 'BLACK'}</span>
                         <button
                           type="button"
                           title="Copy room code"
                           aria-label="Copy room code"
                           className="p-1 hover:opacity-70"
                           onClick={() => navigator.clipboard.writeText(roomCode)}
                         >
                           <Copy size={18} />
                         </button>
                         {roomRole === 'host' && !guestJoined && (
                           <button
                             type="button"
                             onClick={shareRoomInvite}
                             className="flex items-center justify-center gap-2 px-3 py-2 border border-current hover:opacity-70 uppercase text-xs font-bold tracking-wider"
                           >
                             <Share2 size={16} /> {inviteCopied ? 'Link Copied' : 'Share Invite'}
                           </button>
                         )}
                     </div>
                 )}
                 {view === 'local' && <div className="hidden sm:block" />} {/* Spacer for local mode */}

                 <div className="flex flex-col sm:flex-row justify-end gap-2">
                     <button onClick={view === 'online' ? leaveRoom : () => setView('menu')} className="p-4 sm:p-3 border border-current hover:opacity-70 uppercase text-sm font-bold tracking-wider w-full sm:w-auto">
                         Quit
                     </button>
                     
                     {gameStatus === 'playing' && (
                        <div className="flex flex-1 border border-current">
                             <button 
                                onClick={() => setTakeSwitchEnabled(!takeSwitchEnabled)}
                                className={`p-4 sm:p-3 flex-1 sm:flex-none uppercase text-sm font-bold tracking-wider flex items-center justify-center gap-2 transition-colors
                                ${takeSwitchEnabled ? 'bg-red-600 text-white' : (theme === 'dark' ? 'bg-[#1E1E1E] text-[#EDEAE2]' : 'bg-[#EAE4D7] text-[#1C1C1C]')}`}
                             >
                                 <Power size={18} /> Take Switch
                             </button>

                             {( (view === 'local' && ((activeLocalPlayer==='w' && wMove) || (activeLocalPlayer==='b' && bMove))) || 
                                (view === 'online' && ((playerColor==='w' && wMove && !wLocked) || (playerColor==='b' && bMove && !bLocked))) ) && (
                                 <button onClick={lockInMove} className={`p-4 sm:p-3 flex-1 sm:flex-none hover:opacity-80 transition-opacity uppercase text-sm font-bold tracking-wider border-l border-current ${theme === 'dark' ? 'bg-[#EDEAE2] text-[#121212]' : 'bg-[#1C1C1C] text-[#F3EFE6]'}`}>
                                     Confirm
                                 </button>
                             )}
                        </div>
                     )}
                 </div>
             </div>

             {gameStatus !== 'playing' && (
                 <div className={`mt-4 p-6 sm:p-8 border text-center ${theme === 'dark' ? 'border-[#2A2A2A] bg-[#1E1E1E]' : 'border-[#D5CEC0] bg-[#EAE4D7]'}`}>
                     <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-widest mb-6">
                         {gameStatus === 'draw' ? 'Draw!' :
                          gameStatus === 'w_checkmate' ? 'Checkmate! White Wins!' :
                          gameStatus === 'b_checkmate' ? 'Checkmate! Black Wins!' :
                          gameStatus === 'w_win' ? 'White Wins!' : 'Black Wins!'}
                     </h2>
                     <button onClick={view === 'local' ? startLocal : finishOnlineGame} className="w-full sm:w-auto p-4 px-8 border border-current hover:bg-current hover:text-white dark:hover:text-black transition-colors uppercase font-bold tracking-wider">
                         Play Again
                     </button>
                 </div>
             )}
          </div>
        )}
      </main>

      {rulesOpen && (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 touch-none`}>
            <div className={`w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 sm:p-8 border ${theme === 'dark' ? 'bg-[#121212] border-[#2A2A2A]' : 'bg-[#F3EFE6] border-[#D5CEC0]'} relative overscroll-contain`}>
                <button onClick={() => setRulesOpen(false)} className="absolute top-2 right-2 sm:top-4 sm:right-4 p-4 hover:opacity-70">
                    <X size={24} />
                </button>
                <h2 className="text-xl sm:text-2xl font-bold uppercase mb-6 border-b border-current pb-2 pr-8">Rules & Resolution</h2>
                <div className="space-y-4 text-sm sm:text-base leading-relaxed opacity-90">
                    <p><strong>Simultaneous Movement:</strong> Both players select their move blindly. When both lock in, moves resolve simultaneously based on the board state at the start of the turn.</p>
                    <p><strong>Check:</strong> Your king may not remain in check after your own selected move. Moves that leave your king threatened are not available. If your king is in check, you must choose a legal move that gets it out of check.</p>
                    <p><strong>Checkmate:</strong> Checkmate occurs when a king remains in check for two consecutive resolved turns from the same checking piece, while that piece and the king both stay on their same squares. The checked player gets one turn to escape. A position with no legal moves but no check is a stalemate draw. Capturing the king directly also remains an immediate win.</p>
                    <p><strong>King self-capture:</strong> When your king is in check, turn on Take Switch, select your king, then select its current square. This submits a self-capture using the Take Switch collision rule. If the opponent moves a piece onto that exact square in the same turn, your king wins the collision and captures that piece without moving. If the opponent does not target that square, your king remains in check.</p>
                    <p><strong><span className="text-red-500 font-bold">Take Switch:</span></strong> Turning this on expands your piece's movement options to allow targeting any square in its movement geometry, even a friendly-occupied square. The move only executes if the opponent also targets that exact destination this turn. If your king is in check, you may also select the king's current square to attempt the self-capture described above. Ordinary Take Switch moves must still leave your own king safe.</p>
                    <p><strong>Assassin Rule:</strong> If a collision occurs and you used the Take Switch while your opponent didn't, your piece instantly destroys theirs regardless of standard piece value hierarchy (e.g., Pawn kills Queen). If both or neither used it, standard rank rules apply.</p>
                    <p><strong>Dodging:</strong> If you attack a square occupied by an enemy, but they move away simultaneously (without you using the Take Switch), your piece simply moves to that square without capturing.</p>
                    <p><strong>Collisions & Swaps:</strong> If pieces land on the same square, or swap positions, the higher value piece wins. Equal values destroy each other.</p>
                    <p className="p-4 border border-current font-mono text-center my-4">
                        KING (6) &gt; QUEEN (5) &gt; ROOK (4) &gt; BISHOP/KNIGHT (3) &gt; PAWN (1)
                    </p>
                </div>
            </div>
        </div>
