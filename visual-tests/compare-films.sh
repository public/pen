# Stacks moments from the same film in several rounds, one row a round. Run in visual-tests/rounds:
# bash ../compare-films.sh clip-overlap "eq(n,75)+eq(n,200)" out.png r109 r118
clip=$1; frames=$2; out=$3; shift 3
rm -f $out; inputs=(); graph=""; tail=""; i=0
for r in "$@"; do inputs+=(-i $r/$clip.mp4); graph+="[$i]select='$frames',crop=900:700:150:200,scale=600:-2,tile=3x1[v$i];"; tail+="[v$i]"; i=$((i+1)); done
ffmpeg -v error -y "${inputs[@]}" -filter_complex "$graph${tail}vstack=$i" -frames:v 1 $out
