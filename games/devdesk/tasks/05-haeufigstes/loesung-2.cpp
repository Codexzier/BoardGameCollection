#include <algorithm>
#include <map>
#include <vector>

int haeufigstes(const std::vector<int>& verkaeufe) {
    if (verkaeufe.size() == 0) {
        return -1;
    }
    std::map<int, int> zaehler;
    for (std::size_t i = 0; i < verkaeufe.size(); i++) {
        zaehler[verkaeufe[i]] += 1;
    }
    auto it = std::max_element(zaehler.begin(), zaehler.end(),
        [](const auto& a, const auto& b) { return a.second < b.second; });
    return it->first;
}
