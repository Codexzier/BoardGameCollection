#include <unordered_map>
#include <vector>

int haeufigstes(const std::vector<int>& verkaeufe) {
    if (verkaeufe.empty()) return -1;
    std::unordered_map<int, int> anzahl;
    for (int produkt : verkaeufe) {
        ++anzahl[produkt];
    }
    int bestes = verkaeufe[0];
    int maxAnzahl = 0;
    for (const auto& paar : anzahl) {
        if (paar.second > maxAnzahl) {
            maxAnzahl = paar.second;
            bestes = paar.first;
        }
    }
    return bestes;
}
