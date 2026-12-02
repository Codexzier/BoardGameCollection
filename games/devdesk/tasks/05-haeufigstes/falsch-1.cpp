#include <vector>

// Gibt einfach das erste Element zurück – zählt nichts
int haeufigstes(const std::vector<int>& verkaeufe) {
    if (verkaeufe.empty()) return -1;
    return verkaeufe[0];
}
