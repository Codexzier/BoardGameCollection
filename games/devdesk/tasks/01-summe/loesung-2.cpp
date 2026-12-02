#include <vector>

int summe(const std::vector<int>& werte) {
    int total = 0;
    for (int w : werte)
        total = total + w;
    return total;
}
