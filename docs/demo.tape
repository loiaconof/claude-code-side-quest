# The README's demo: open the pane, play Snake, see the high score.
#
# Record it with vhs (https://github.com/charmbracelet/vhs), from the
# repository root, in a folder Claude Code already trusts:
#
#   vhs docs/demo.tape
#
# The food lands at random and the keys below are fixed, so the snake does
# not always eat on its way. The last line fails a take where it did not:
# run it again.
#
# The take lands in docs/demo.raw.gif, which git ignores: Claude Code's
# banner and status line can show account details, such as the plan or its
# usage. Cover them, then look through every frame before committing:
#
#   ffmpeg -i docs/demo.raw.gif -filter_complex "[0:v]\
#   drawbox=x=128:y=73:w=520:h=18:color=0x171717:t=fill,\
#   drawbox=x=28:y=584:w=1123:h=19:color=0x171717:t=fill:enable='lt(t,2.18)',\
#   drawbox=x=28:y=584:w=620:h=19:color=0x171717:t=fill:enable='gte(t,2.18)',\
#   drawbox=x=352:y=648:w=799:h=18:color=0x171717:t=fill,\
#   drawbox=x=186:y=666:w=965:h=17:color=0x171717:t=fill,\
#   split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none" \
#   docs/demo.gif
#
# The boxes fit the window set below: the banner's second line (model and
# plan); the notices over the prompt, across the window until the pane opens
# (about 2.2 s in), then on the chat's side; and the status line after the
# folder's name and after "auto mode on". 0x171717 is vhs's default
# background. The window is 41 rows tall, so the pane is tall enough for the
# cabinet's XL tier, logo and all. The IDE connection is off, so the prompt
# shows no open file.

Output docs/demo.raw.gif

Require claude

Set Shell zsh
Set Columns 124
Set Rows 41
Set FontSize 14
Set Padding 20
Set Framerate 24
Set TypingSpeed 60ms

# Start Claude Code off camera, with the mod loaded from this folder.
Hide
Type "export PS1='$ ' CLAUDE_CODE_NO_FLICKER=1 CLAUDE_CODE_HIDE_CWD=1 CLAUDE_CODE_DISABLE_TERMINAL_TITLE=1 CLAUDE_CODE_AUTO_CONNECT_IDE=false && clear"
Enter
Type "claude --plugin-dir ."
Enter
Wait+Screen@60s /Claude Code v/
Sleep 4s
Show

Sleep 1s
Type "/side-quest"
Sleep 500ms
Enter
Sleep 2500ms

# The menu: 1 picks Snake.
Type "1"
Sleep 1500ms

# The snake starts in the middle heading right, one cell every 150 ms. It
# sweeps the top half in rows two apart, then the bottom half, and ends
# against the right wall.
Right
Sleep 1200ms
Up
Sleep 300ms
Left
Sleep 2550ms
Up
Sleep 300ms
Right
Sleep 2550ms
Up
Sleep 300ms
Left
Sleep 2550ms
Down
Sleep 1200ms
Right
Sleep 2550ms
Down
Sleep 300ms
Left
Sleep 2550ms
Down
Sleep 300ms
Right
Sleep 4s

# Game over: back to the menu, where the high score shows.
Sleep 2s
Type "m"
Sleep 3s
Wait+Screen@1s /HI 000[1-9]0/
